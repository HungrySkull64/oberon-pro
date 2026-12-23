'use strict';
// The Sound panel's buttons and right-click menu. Each edit is one undo step; the
// edits themselves are in part-edits.js.
//   part     needs a part picked out
//   view     shown in this view only: 'wave' or 'pitches' (pitch-view.js)
//   source   shown for media open from the bin (the others are for the timeline)
const ROOM_ACTIONS = [
  {
    id: 'spot-mend',
    label: 'Mend',
    title: 'Blend what is in this box into the sound just above and below it: for a whistle, a beep or a ring',
    view: 'pitches',
    part: true,
    run: (part) => repairRoomSpot(part, () => null),
  },
  {
    id: 'spot-less',
    label: 'Quieter',
    title: 'Turn what is in this box down by 6 dB. Again for more',
    view: 'pitches',
    part: true,
    run: (part) => repairRoomSpot(part, (less) => (less || 0) + 6),
  },
  {
    id: 'spot-out',
    label: 'Take out',
    title: 'Silence what is in this box, and leave every other pitch alone (Delete)',
    view: 'pitches',
    part: true,
    run: (part) => repairRoomSpot(part, () => 80),
  },
  {
    id: 'spot-back',
    label: 'Put back',
    title: 'Undo the repairs in this box',
    view: 'pitches',
    part: true,
    ready: () => spotsInPart().length > 0,
    run: (part) => putBackSpots(part),
  },
  {
    id: 'cut',
    label: 'Cut out',
    title: 'Take this part out and close the gap (Delete)',
    part: true,
    run: ({ a, b }) => {
      if (takeOutPart(room.track, a, b, true)) room.part = null;
      return snapFrame(a);
    },
  },
  {
    id: 'keep',
    label: 'Keep only this',
    title: 'Trim away everything around this part',
    part: true,
    run: ({ a, b }) => {
      keepOnlyPart(room.track, a, b);
      room.part = null;
    },
  },
  {
    id: 'silence',
    label: 'Silence',
    title: 'Make this part silent, keeping its time',
    part: true,
    run: ({ a, b }) => changePartVolume(room.track, a, b, silentPart),
  },
  {
    id: 'fade-in',
    view: 'wave',
    label: 'Fade in',
    title: 'Fade in over this part, or over the first second of the clip',
    run: (part, c) => fadeRoom(c, 'in'),
  },
  {
    id: 'fade-out',
    view: 'wave',
    label: 'Fade out',
    title: 'Fade out over this part, or over the last second of the clip',
    run: (part, c) => fadeRoom(c, 'out'),
  },
  {
    id: 'full',
    view: 'wave',
    label: 'Full volume',
    title: 'As loud as it goes without distorting, for this part or the whole clip',
    run: ({ a, b }) => {
      const db = dbToFull(room.track, a, b);
      if (db === null) return;
      changePartVolume(room.track, a, b, (fx, from, to) => louderPart(fx, from, to, db));
      setStatusHint(`Volume ${db < 0 ? 'down' : 'up'} by ${Math.abs(db).toFixed(1)} dB`);
    },
  },
  {
    id: 'pauses',
    view: 'wave',
    label: 'Remove pauses',
    title: 'Take out the quiet gaps in this part or clip, and close them up',
    run: ({ a, b }) => {
      const { count, seconds } = takeOutPauses(room.track, a, b);
      room.part = null;
      setStatusHint(count ? `Took out ${count} pauses, ${seconds.toFixed(1)} s in all` : 'No long pauses found');
    },
  },
  {
    id: 'blend',
    view: 'wave',
    label: 'Blend into next',
    title: 'Mix this song into the one after it, with their beats in step',
    ready: (c) => !!nextOnTrack(c),
    own: true, // makes its own undo step, once the tempos are known
    run: (part, c) => {
      blendWithNext(c);
    },
  },
  {
    id: 'add',
    label: 'Add to timeline',
    title: 'Put this part (or all of it) at the end of the timeline',
    source: true,
    own: true,
    run: () => {
      appendToTimeline(roomSource());
    },
  },
];

function fadeRoom(c, way) {
  const second = Math.min(1, clipLen(c) / 2);
  const end = way === 'in' ? { a: c.start, b: c.start + second } : { a: clipEnd(c) - second, b: clipEnd(c) };
  const { a, b } = room.part || end;
  fadePart(room.track, a, b, way);
}

// Does this action belong to what the panel shows?
const fitsRoom = (action) =>
  !!action.source === !!roomSource() && (!action.view || (action.view === 'pitches') === room.pitches);

function canRunRoomAction(action) {
  const c = roomClip();
  if (!c || !fitsRoom(action)) return false;
  if (action.source) return true;
  return (!action.part || !!room.part) && !trackLocked(room.track) && (!action.ready || action.ready(c));
}

function runRoomAction(id) {
  const action = ROOM_ACTIONS.find((x) => x.id === id);
  if (!canRunRoomAction(action)) return;
  const c = roomClip();
  if (action.own) {
    action.run(partOrClip(), c);
    return;
  }
  commit();
  const at = action.run(partOrClip(), c);
  timelineChanged();
  if (at !== undefined) activeMode().seek(at);
}

// ---------- The buttons ----------

for (const action of ROOM_ACTIONS) {
  const b = make('button', `btn snd-act${action.part ? ' for-part' : ''}`, action.label);
  b.id = `snd-${action.id}`;
  b.title = action.title;
  b.addEventListener('click', () => {
    runRoomAction(action.id);
    roomEl.focus(); // keys go on working on the waveform
  });
  $('snd-acts').append(b);
}

function refreshRoomButtons() {
  for (const action of ROOM_ACTIONS) {
    const b = $(`snd-${action.id}`);
    b.hidden = !canRunRoomAction(action);
  }
  const c = roomClip();
  const beat = c && steadyBeat(c.m);
  $('snd-tempo').hidden = !beat;
  if (beat) $('snd-tempo').textContent = tempoText(heardBpm(c));
  showPressed($('snd-loop'), room.loop);
  showPressed($('snd-pitches'), room.pitches);
  const part = roomPart();
  const band = bandOf(part);
  $('snd-times').textContent = part
    ? `${clockText(part.a, 2)} to ${clockText(part.b, 2)} · ${(part.b - part.a).toFixed(2)} s${band ? ` · ${bandText(band)}` : ''}`
    : room.pitches
      ? 'Drag a box around a noise to repair it'
      : 'Drag across the sound to pick a part';
}

function roomMenu(x, y) {
  const items = ROOM_ACTIONS.filter(fitsRoom).map((a) => ({
    label: a.label,
    title: a.title,
    disabled: !canRunRoomAction(a),
    keys: a.id === (bandOf(room.part) ? 'spot-out' : 'cut') ? 'Delete' : undefined,
    action: () => runRoomAction(a.id),
  }));
  openMenu(x, y, [
    { label: 'Play', keys: 'Space', action: playRoom },
    { line: true },
    ...items,
    { line: true },
    { label: 'Tempo…', disabled: isSequence(roomClip().m), action: () => openTempo(x, y) },
    { label: 'Zoom to fit', keys: '\\', action: () => fitRoom() },
    { label: 'Show everything', action: () => fitRoom(true) },
  ]);
}

const roomButton = (id, action) =>
  $(id).addEventListener('click', () => {
    action();
    roomEl.focus();
  });
roomButton('snd-play', playRoom);
roomButton('snd-loop', () => {
  room.loop = !room.loop;
  refreshRoomButtons();
});
roomButton('snd-pitches', () => showPitches(!room.pitches));
roomButton('snd-zoom-out', () => zoomRoom(1 / 1.5));
roomButton('snd-zoom-fit', () => fitRoom());
roomButton('snd-zoom-in', () => zoomRoom(1.5));

function openTempo(x, y) {
  const c = roomClip();
  const t = activeMode().time();
  tempoMenu(c.m, isAt(c, t) ? soundTime(c, t) : null, x, y);
}
$('snd-more').addEventListener('click', () => {
  const r = $('snd-more').getBoundingClientRect();
  if (roomClips().length) roomMenu(r.left, r.bottom + 4);
});
$('snd-tempo').addEventListener('click', () => {
  const r = $('snd-tempo').getBoundingClientRect();
  openTempo(r.left, r.bottom + 4);
});
