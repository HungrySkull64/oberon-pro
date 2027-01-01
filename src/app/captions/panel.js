'use strict';
// The Captions panel: making captions, how long they are and how they look, and a
// list of them all to correct. Typing changes the words only; when each is said is
// kept (shapes/word-times.js).

const captionList = $('cap-list');
const captionRows = { ids: '', byId: new Map(), now: null };

// ---------- The list ----------

function renderCaptions() {
  if (!$('captions').offsetParent) return; // not showing
  const clips = captionClips();
  $('cap-empty').hidden = clips.length > 0;
  $('cap-make').textContent = clips.length ? 'Make them again' : 'Make captions';
  $('cap-make').classList.toggle('primary', !clips.length);
  $('cap-save').disabled = !clips.length;
  showCaptionLook(clips);
  const ids = clips.map((c) => c.id).join();
  if (ids !== captionRows.ids) {
    captionRows.ids = ids;
    captionRows.byId = new Map(clips.map((c) => [c.id, captionRow(c.id)]));
    captionList.replaceChildren(...captionRows.byId.values());
  }
  for (const c of clips) captionRows.byId.get(c.id).show(c);
  followCaptions();
}

function captionRow(id) {
  const row = make('li', 'cap-row');
  const time = make('button', 'cap-time');
  time.title = 'Go there';
  const box = make('textarea', 'cap-words');
  box.rows = 1;
  box.spellcheck = false;
  const remove = make('button', 'fx-icon', '✕');
  remove.title = 'Delete this caption';
  sayAs(remove, 'Delete this caption');
  row.append(time, box, remove);
  time.addEventListener('click', () => pickCaption(id));
  box.addEventListener('focus', () => pickCaption(id));
  remove.addEventListener('click', () => {
    commit();
    tl.clips = tl.clips.filter((c) => c.id !== id);
    timelineChanged();
  });
  typeInCaption(box, id);
  row.show = (c) => {
    time.textContent = clockText(c.start);
    sayAs(time, `Go to ${time.textContent}`);
    sayAs(box, `Caption at ${time.textContent}`);
    if (document.activeElement !== box) box.value = captionText(c);
    box.disabled = remove.disabled = !unlocked(c);
  };
  return row;
}

// Selects a caption, so Adjust shows its style, and goes to it.
function pickCaption(id) {
  const c = clipById(id);
  setMode('timeline');
  activeMode().pause();
  tl.selected = new Set([id]);
  adjust.focus = madeEffect(c).id;
  selectionChanged();
  if (!isAt(c, tl.playhead)) programSeek(c.start);
  followPlayhead();
}

function typeInCaption(box, id) {
  const edit = oneChange(
    { type: 'words' },
    {
      set: (words) => {
        const c = clipById(id);
        c.effects = withText(c, { words });
        renderClips();
        redrawProgram();
      },
      done: lookChanged,
    },
  );
  box.addEventListener('input', () => edit.change(box.value));
  box.addEventListener('blur', edit.finish);
  box.addEventListener('keydown', (e) => {
    const at = box.selectionStart === box.selectionEnd ? box.selectionStart : null;
    if (e.key === 'Escape') box.blur();
    else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      edit.finish();
      divideAt(id, box.value.slice(0, box.selectionStart), box.value.slice(box.selectionEnd));
    } else if (e.key === 'Backspace' && at === 0) {
      e.preventDefault();
      edit.finish();
      joinToPrevious(id);
    } else return;
    e.stopPropagation();
  });
}

function editCaption(id, place) {
  const box = captionRows.byId.get(id).querySelector('textarea');
  box.focus();
  box.setSelectionRange(place, place);
}

// Enter: what is after the cursor becomes the next caption.
function divideAt(id, before, after) {
  const was = snapshot();
  const next = divideCaption(clipById(id), before, after);
  if (!next) return;
  commit(was);
  timelineChanged();
  editCaption(next.id, 0);
}

// Backspace at the start: joins the caption to the one before.
function joinToPrevious(id) {
  const clips = captionClips();
  const i = clips.findIndex((c) => c.id === id);
  const [a, b] = [clips[i - 1], clips[i]];
  if (!a || !joinable(a, b)) return;
  const place = captionText(a).trim().length + 1;
  commit();
  joinCaptions(a, b);
  timelineChanged();
  editCaption(a.id, place);
}

// Marks the caption showing now, and keeps it in sight while playing.
function followCaptions() {
  const c = tl.clips.find((x) => isCaption(x) && isAt(x, tl.playhead));
  const row = c && captionRows.byId.get(c.id);
  if (row === captionRows.now) return;
  captionRows.now?.classList.remove('now');
  captionRows.now = row;
  row?.classList.add('now');
  if (row && activeMode().playing()) row.scrollIntoView({ block: 'nearest' });
}

// ---------- Making them ----------

function showCaptionListening() {
  $('cap-listening').hidden = !captionJob.on;
  $('cap-make').disabled = captionJob.on;
  $('cap-fill').style.width = `${captionJob.share * 100}%`;
  $('cap-doing').textContent = `Listening… ${Math.floor(captionJob.share * 100)}%`;
}

// ---------- Their looks ----------

function showCaptionLook(clips) {
  const now = clips.length ? captionLookOn(madeEffect(styledCaption(clips)))?.name : nextCaptionLook()?.name;
  const names = [...new Set(captionLooks().map((l) => l.name))];
  const own = names.includes(now) ? [] : [new Option('Your settings', '')];
  $('cap-look').replaceChildren(...own, ...names.map((name) => new Option(name, name)));
  $('cap-look').value = own.length ? '' : now;
}

function putCaptionLook(name) {
  const look = captionLookNamed(name);
  const all = captionClips();
  const c = styledCaption(all.filter(unlocked));
  if (!look) return;
  if (all.length && !c) {
    showCaptionLook(all);
    setStatusHint('These captions are on a locked track');
    return;
  }
  const ofKit = name === kitCaptionLook()?.name;
  if (!ofKit) setCaptionHow({ look: name });
  const other = !!project.kit?.captions && usesKitCaptions() !== ofKit;
  if (!c && !other) return;
  commit();
  if (other) project.kit = { ...project.kit, captionsOff: !ofKit };
  if (!c) return;
  c.effects = c.effects.map((e) => (isLayerKind(e) ? withLook(e, look) : e));
  shareCaptionStyle(c);
  lookChanged();
}

// In Adjust, over a caption's settings: whether they are every caption's.
function captionStyleRow(c) {
  const row = make('label', 'cap-same');
  const box = make('input');
  box.type = 'checkbox';
  box.checked = !c.caption.own;
  box.addEventListener('change', () => {
    commit();
    setOwnStyle(c, !box.checked);
    lookChanged();
  });
  row.append(box, 'Same style on every caption');
  return row;
}

// ---------- Controls ----------

fillSelect('cap-length', CAPTION_LENGTHS, captionHow.length);
$('cap-length').addEventListener('change', (e) => setCaptionLength(e.target.value));
$('cap-ums').checked = captionHow.ums;
$('cap-ums').addEventListener('change', (e) => setCaptionHow({ ums: e.target.checked }));
$('cap-look').addEventListener('change', (e) => putCaptionLook(e.target.value));
$('cap-make').addEventListener('click', makeCaptions);
$('cap-stop').addEventListener('click', stopListeningForCaptions);
$('cap-open').addEventListener('click', openCaptionFile);
$('cap-save').addEventListener('click', saveCaptionFile);
$('t-captions').addEventListener('click', () => showPanel('captions'));
