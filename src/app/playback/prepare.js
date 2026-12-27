'use strict';
// Makes heavy parts of the edit ready while it is paused and nobody touches anything, so
// that they play smoothly. Each is drawn as it would be while playing, into a small video
// that prepared.js plays in its place. Only for playing: a paused picture, and an export,
// is always drawn anew. Whether to do so suits this computer, so it is kept here and not
// in projects.
const PREPARE_KEY = 'wavecut.prepare';
const QUIET_MS = 1000; // ms without a key or the mouse before going on

const prepared = {
  on: localStorage.getItem(PREPARE_KEY) !== 'off',
  ready: new Map(), // key -> { n, file, bytes }
  easy: new Set(), // keys of parts that need nothing, or can't be made
  keys: new Map(), // part -> its key, until something changes
  changed: new Map(), // path -> when the file last changed
  touched: 0, // when the person last did something
  making: null, // the key of the part being made
};

function keyOfPart(n) {
  if (!prepared.keys.has(n)) {
    const { changed } = prepared;
    prepared.keys.set(n, partKey(n, { size: prog.playSize, effects: quality.effects, changed }));
  }
  return prepared.keys.get(n);
}

// Call after anything that may change how the edit looks.
const lookAgain = () => prepared.keys.clear();

// ---------- When ----------

for (const kind of ['pointermove', 'pointerdown', 'wheel', 'keydown']) {
  window.addEventListener(
    kind,
    () => {
      prepared.touched = performance.now();
    },
    { capture: true, passive: true },
  );
}

// Nothing else is going on: no playing, exporting or recording, and no window in front.
const mayPrepare = () =>
  prepared.on &&
  !progOn() &&
  !activeMode().playing() &&
  !exp.job &&
  !isExportingBehind() &&
  !speedCheck.job &&
  !isRecording() &&
  !exactProg.busy &&
  !$('viewer').closest('[inert]');

const isQuiet = () => mayPrepare() && performance.now() - prepared.touched > QUIET_MS;

// Waits for a quiet moment. False when `still` no longer holds, or this is turned off.
async function quietMoment(still = () => true) {
  while (!isQuiet()) {
    if (!prepared.on || !still()) return false;
    await pause(100);
  }
  return still();
}

// ---------- Which ----------

async function noteChangedFiles() {
  const files = filesUsed(tl.clips);
  const times = await ob.prepared.changed(files);
  if (files.every((file, i) => prepared.changed.get(file) === times[i])) return;
  files.forEach((file, i) => prepared.changed.set(file, times[i]));
  lookAgain();
}

async function isHeavyPart(n, still) {
  for (const t of momentsOf(partSpan(n))) {
    if (!(await quietMoment(still))) return false;
    if (tooSlow(t)) return true;
    await pause(0);
  }
  return false;
}

// The next part to make, as { n, key, rank }, or null when all are done.
async function nextPart() {
  const order = partOrder(partCount(), partAt(tl.playhead));
  let breath = performance.now();
  for (const [rank, n] of order.entries()) {
    if (performance.now() - breath > 10) {
      await pause(0); // a long edit has many parts
      breath = performance.now();
    }
    if (!(await quietMoment())) return null;
    if (n >= partCount()) return null; // cut short meanwhile, which starts this over
    const key = keyOfPart(n);
    if (prepared.ready.has(key) || prepared.easy.has(key)) continue;
    const same = () => keyOfPart(n) === key;
    if (await isHeavyPart(n, same)) return { n, key, rank };
    if (!same() || !prepared.on) return null;
    prepared.easy.add(key);
  }
  return null;
}

// Deletes parts to make room for one that far from the front. False if there is none.
function makeRoomFor(rank) {
  const order = partOrder(partCount(), partAt(tl.playhead));
  const rankOf = (key, n) => (n < partCount() && keyOfPart(n) === key ? order.indexOf(n) : Infinity);
  const ready = [...prepared.ready].map(([key, { n, bytes }]) => ({ key, bytes, rank: rankOf(key, n) }));
  const drop = roomFor(rank, ready);
  drop?.forEach(forgetPart);
  return !!drop;
}

function forgetPart(key) {
  const part = prepared.ready.get(key);
  prepared.ready.delete(key);
  if (part) ob.prepared.delete([part.file]);
}

// ---------- Making ----------

// Call it when there may be something to prepare.
const prepareParts = newestWins(async () => {
  if (!prepared.on || !tl.clips.length || !(await quietMoment())) return;
  await noteChangedFiles();
  for (;;) {
    const next = await nextPart();
    if (!next || !makeRoomFor(next.rank)) return;
    const file = await ob.prepared.newFile();
    if (!file) return; // the disk is nearly full
    await makePart(next, file);
    renderReady();
  }
});

async function makePart({ n, key }, file) {
  prepared.making = key;
  try {
    await writeReadyPart(n, file, () => keyOfPart(n) === key && prepared.on);
    prepared.ready.set(key, { n, file, bytes: await ob.prepared.bytes(file) });
  } catch (e) {
    ob.prepared.delete([file]);
    // It plays as it always did, and isn't tried again.
    if (!(e instanceof ExportStopped)) prepared.easy.add(key);
  } finally {
    prepared.making = null;
  }
}

// Draws every frame of part n into `file`, for as long as `still` holds.
async function writeReadyPart(n, file, still) {
  const { from, frames } = partSpan(n);
  const { w, h } = prog.playSize;
  const out = { ...renderCanvas(w, h), preview: true };
  const writer = ob.prepared.write({ output: file, width: w, height: h, ...rateParts(project.rate) });
  const open = new Map();
  const job = {
    get stopped() {
      return !still();
    },
  };
  try {
    for (let i = 0; i < frames; i++) {
      if (!(await quietMoment(still))) throw new ExportStopped();
      const began = performance.now();
      await drawPartFrame(from + i / project.fps, out, open, job);
      await writer.writeCanvas(out.canvas);
      // Leaves the computer half of its time.
      await pause((performance.now() - began) / 2);
    }
    await writer.finish();
  } catch (e) {
    writer.cancel();
    throw e;
  } finally {
    for (const p of open.values()) p.player.stop();
  }
}

async function drawPartFrame(t, out, open, job) {
  const layers = layersAt(t);
  for (const { clip } of fromFiles(layers)) if (!open.has(clip.id)) open.set(clip.id, openPlayingPicture(clip, t));
  const pictures = await Promise.all(
    layers.map(({ clip }) => (isMade(clip) ? null : clipPictureAt(open.get(clip.id), t, job))),
  );
  if (job.stopped) throw new ExportStopped();
  const failed = fxFailed;
  fxFailed = false;
  composite(
    layers.map((l, i) => ({ ...l, canvas: pictures[i] })),
    out,
  );
  if (fxFailed) throw new Error('An effect could not be drawn');
  fxFailed = failed;
}

// Clip c's pictures from time t on, as they are while playing: see openClipPicture for an export's.
function openPlayingPicture(c, t) {
  const size = clipSize(c, true);
  const player = makePlayer(c.m, size, { audio: false });
  if (c.m.kind !== 'image') player.start(srcTime(c, Math.max(t, visibleFrom(c))) + 1e-6, c.back);
  const canvas = sized(size.w, size.h);
  return { c, player, canvas, ctx: context2d(canvas, isDeep(c.m)) };
}

// ---------- On and off ----------

function usePrepared(on) {
  prepared.on = on;
  localStorage.setItem(PREPARE_KEY, on ? 'on' : 'off');
  if (on) prepareParts();
  else {
    prepared.ready.clear();
    prepared.easy.clear();
    ob.prepared.deleteAll();
  }
  renderReady();
}

const prepareItem = () => ({
  label: 'Prepare heavy parts while paused',
  title: 'Parts with many effects are made ready when you stop, so they play smoothly. Exports are not affected.',
  checked: prepared.on,
  action: () => usePrepared(!prepared.on),
});

// A thin line along the ruler, over what is ready.
function renderReady() {
  for (const el of rulerEl.querySelectorAll('.tl-ready')) el.remove();
  const now = [...prepared.ready].filter(([key, { n }]) => n < partCount() && keyOfPart(n) === key);
  for (const { from, to } of readyStretches(now.map(([, { n }]) => n))) {
    const line = make('div', 'tl-ready');
    line.style.left = `${xOf(from)}px`;
    line.style.width = `${xOf(to - from)}px`;
    rulerEl.append(line);
  }
}

if (!ob.background.isHelper) ob.prepared.deleteAll(); // left by a crash
