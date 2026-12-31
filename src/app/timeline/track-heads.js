'use strict';
// The track headers on the left of the timeline and the lanes beside them:
// names, the mute / solo / lock / hide switches, resizing (drag a header's
// bottom edge, or Alt+scroll over it), and the right-click menu for adding,
// removing and renaming tracks. The tracks themselves are data in tracks.js.

const headsEl = $('tl-heads');
const RESIZE_EDGE = 6; // px at a header's bottom that resize it

// Switches on each header: [field, label, title], by kind. The lock has a sign instead.
const TRACK_SWITCHES = {
  video: [
    ['hide', '◉', 'Hide this track (its pictures are not shown or exported)'],
    ['lock', '', 'Lock this track (its clips cannot be changed)'],
  ],
  audio: [
    ['mute', 'M', 'Mute this track'],
    ['solo', 'S', 'Solo: hear only soloed tracks'],
    ['lock', '', 'Lock this track (its clips cannot be changed)'],
  ],
};

let laneLayout = ''; // which tracks the lanes were last built for

// Rebuilds the headers, and the lanes when the tracks changed.
function renderTracks() {
  shareRoom();
  const layout = TRACKS.map((t) => t.id).join();
  if (layout !== laneLayout) {
    laneLayout = layout;
    lanesEl.replaceChildren(...TRACKS.map(makeLane));
  }
  for (const lane of lanesEl.children) {
    const t = trackById(lane.dataset.track);
    lane.style.height = `${heightOf(t.id)}px`;
    lane.hidden = !heightOf(t.id);
    lane.classList.toggle('locked', t.lock);
    lane.classList.toggle('off', t.hide || !trackHeardOrVideo(t));
  }
  headsEl.replaceChildren(headsEl.firstElementChild, ...TRACKS.filter((t) => heightOf(t.id)).map(makeHead));
}

const trackHeardOrVideo = (t) => t.kind === 'video' || trackHeard(t.id);

function makeLane(t) {
  const lane = make('div', `tl-lane ${t.kind}`);
  lane.dataset.track = t.id;
  return lane;
}

function makeHead(t) {
  const h = make('div', `tl-head ${t.kind}${t.lock ? ' locked' : ''}`);
  h.style.height = `${heightOf(t.id)}px`;
  h.dataset.head = t.id;
  const name = make('span', 'tl-head-name', trackLabel(t));
  name.title = `${t.id}: double-click to rename, right-click for more`;
  name.addEventListener('dblclick', () => renameTrack(t, name));
  const switches = make('span', 'tl-switches');
  for (const [field, label, title] of TRACK_SWITCHES[t.kind]) {
    const b = showPressed(make('button', 'tl-switch', label), t[field]);
    if (field === 'lock') b.append(make('span', 'lock-sign')); // a padlock (tracks.css)
    b.title = title;
    b.dataset.field = field;
    sayAs(b, `${field[0].toUpperCase()}${field.slice(1)} ${trackLabel(t)}`);
    b.addEventListener('click', () => flipSwitch(t, field));
    switches.append(b);
  }
  h.append(name, switches);
  return h;
}

// Who is heard can change while playing.
function flipSwitch(t, field) {
  const heard = ['mute', 'solo'].includes(field);
  changeTrack(() => (t[field] = !t[field]), heard ? lookChanged : timelineChanged);
}

// One undo step, then redraw everything that depends on tracks.
function changeTrack(change, redraw = timelineChanged) {
  commit();
  change();
  redraw();
}

function renameTrack(t, nameEl) {
  const input = make('input', 'tl-head-input');
  input.value = t.name;
  input.placeholder = t.id;
  sayAs(input, `Name of ${t.id}`);
  input.maxLength = 24;
  nameEl.replaceWith(input);
  input.focus();
  input.select();
  const done = (keep) => {
    if (keep && input.value.trim() !== t.name) changeTrack(() => (t.name = input.value.trim()));
    else renderTracks();
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing a name must not trigger shortcuts
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') done(false);
  });
  input.addEventListener('blur', () => done(true), { once: true });
}

// ---------- Adding, removing, menus ----------

function addTrackOf(kind) {
  const before = snapshot();
  if (!addTrack(kind)) {
    setStatusHint(`${MAX_TRACKS} ${kind} tracks is the most there can be`);
    return;
  }
  commit(before);
  timelineChanged();
  if (kind === 'video') putVideoAway(false); // so it can be seen
}

function deleteTrack(id) {
  const before = snapshot();
  const why = removeTrack(id);
  if (why) {
    setStatusHint(why);
    return;
  }
  commit(before);
  timelineChanged();
}

headsEl.addEventListener('contextmenu', (e) => {
  const head = e.target.closest('.tl-head');
  e.preventDefault();
  const t = head && trackById(head.dataset.head);
  const items = [
    { label: 'Add video track', action: () => addTrackOf('video') },
    { label: 'Add audio track', action: () => addTrackOf('audio') },
  ];
  if (t) {
    items.push(
      { line: true },
      { label: `Rename ${t.id}`, action: () => renameTrack(t, head.querySelector('.tl-head-name')) },
      ...(t.kind === 'audio' ? [{ label: 'Level and effects…', action: () => openMixer(t.id) }] : []),
      { label: 'Reset height', action: () => changeTrack(() => setTrackHeight(t.id, TRACK_HEIGHT.start[t.kind])) },
      { label: `Delete ${trackLabel(t)}`, action: () => deleteTrack(t.id) },
    );
  }
  openMenu(e.clientX, e.clientY, items);
});

$('t-add-video').addEventListener('click', () => addTrackOf('video'));
$('t-add-audio').addEventListener('click', () => addTrackOf('audio'));

// ---------- Resizing ----------

// Alt+scroll over a header makes that track taller or shorter.
headsEl.addEventListener(
  'wheel',
  (e) => {
    const head = e.target.closest('.tl-head');
    if (!e.altKey || !head) return;
    e.preventDefault();
    const t = trackById(head.dataset.head);
    changeTrack(() => setTrackHeight(t.id, t.h + (e.deltaY < 0 ? 8 : -8)));
  },
  { passive: false },
);

let resizing = null;
headsEl.addEventListener('pointermove', (e) => {
  if (resizing) {
    setTrackHeight(resizing.id, resizing.h0 + (e.clientY - resizing.y0));
    renderTracks();
    renderClips();
    return;
  }
  const head = e.target.closest('.tl-head');
  headsEl.style.cursor = head && atBottomEdge(head, e) ? 'ns-resize' : '';
});
headsEl.addEventListener('pointerdown', (e) => {
  const head = e.target.closest('.tl-head');
  if (e.button !== 0 || !head || !atBottomEdge(head, e)) return;
  headsEl.setPointerCapture(e.pointerId);
  const t = trackById(head.dataset.head);
  commit();
  // As high as they are drawn, so its edge follows the mouse.
  for (const x of tracksOf('audio')) setTrackHeight(x.id, heightOf(x.id));
  trackRoom.held = t.id;
  resizing = { id: t.id, h0: heightOf(t.id), y0: e.clientY };
});
headsEl.addEventListener('pointerup', () => {
  if (!resizing) return;
  resizing = null;
  trackRoom.held = null;
  timelineChanged();
});

const atBottomEdge = (head, e) => head.getBoundingClientRect().bottom - e.clientY <= RESIZE_EDGE;
