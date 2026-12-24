'use strict';
// Timing one thing at a time for the speed check: playing, stopping on a frame and
// exporting, each with the app's own players, drawing and exporter. `job`: { stopped }.
const WARM_UP = { frames: 16, ms: 1500 }; // not counted: pictures read ahead, shaders being made
const TIMED_MS = 3000; // at the most, for a slow computer

const stopIfAsked = (job) => {
  if (job.stopped) throw new ExportStopped();
};

// Adds up where the time goes: clock.reading, clock.drawing and so on, in ms.
async function clocked(clock, what, work) {
  const began = performance.now();
  const result = await work();
  clock[what] = (clock[what] || 0) + performance.now() - began;
  return result;
}

const perFrame = (clock, ms, frames) => ({
  fps: (frames * 1000) / ms,
  ...Object.fromEntries(Object.entries(clock).map(([what, sum]) => [what, sum / frames])),
});

// The graphics card works on after it is given something to draw. Reading a pixel waits for
// it, on a canvas made for that: one that is read often is moved off the card.
function cardDone(canvas) {
  const { ctx } = plainCanvas({ w: 256, h: 256 });
  ctx.drawImage(canvas, 0, 0, 256, 256);
  ctx.getImageData(0, 0, 1, 1);
}

// Frames to give the card before waiting for it, when one takes `ms`: a few at once, as
// playing does, but never so many that a slow one falls far behind.
const framesAtOnce = (ms) => Math.max(1, Math.min(8, Math.floor(100 / ms)));

// Plays media `m` at `size` as fast as it can go: { fps, reading, drawing }.
async function timePlaying(m, size, job) {
  const player = makePlayer(m, size, { audio: false });
  const { canvas } = plainCanvas(size);
  const fps = mediaFps(m);
  const last = Math.floor(mediaLength(m) * fps) - 1;
  const opened = performance.now();
  let clock = {};
  let [began, first, n, atOnce] = [null, 0, 0, 1];
  player.start(0);
  try {
    for (; n < last; n++) {
      stopIfAsked(job);
      const now = performance.now();
      if (began === null && n && (n >= WARM_UP.frames || now - opened > WARM_UP.ms)) {
        cardDone(canvas);
        [began, first, clock] = [performance.now(), n, {}];
      } else if (began !== null && now - began > TIMED_MS) break;
      const t = n / fps + 1e-6;
      await clocked(clock, 'reading', () => waitFor(() => player.frameReady(t), m, job));
      const drew = performance.now();
      await clocked(clock, 'drawing', () => {
        player.drawFrameAt(t, canvas);
        if (n % atOnce === 0) cardDone(canvas);
      });
      if (atOnce === 1) atOnce = framesAtOnce(performance.now() - drew);
      await scheduler.yield(); // the window stays awake
    }
    await clocked(clock, 'drawing', () => cardDone(canvas));
    return perFrame(clock, performance.now() - began, n - first);
  } finally {
    player.stop();
  }
}

const EXACT_AT = [0.31, 0.85, 0.12, 0.56, 0.97]; // parts of the video, in no order

// How long the exact picture takes after the playhead stops, in ms: the middle one of a few.
async function timeStopping(m, size, job) {
  const player = makePlayer(m, size, { audio: false });
  const frames = Math.floor(mediaLength(m) * mediaFps(m)) - 1;
  await player.exactFrame(0);
  const took = [];
  for (const part of EXACT_AT) {
    stopIfAsked(job);
    // The first times, the engine finds out whether the graphics card is quicker.
    const began = performance.now();
    await player.exactFrame(Math.floor(part * frames));
    took.push(performance.now() - began);
  }
  return took.sort((a, b) => a - b)[Math.floor(took.length / 2)];
}

// Pictures a second made ahead for dragging the playhead (playback/strips.js).
async function timeStrips(m) {
  const { fpsNum, fpsDen } = m.info.video;
  const began = performance.now();
  const pictures = await ob.strip({ path: m.path, longest: DRAG_LONGEST, fpsNum, fpsDen }, 0, STRIP_PART);
  return (pictures.length * 1000) / (performance.now() - began);
}

// Exports sequence `s` with `options` (what ob.createExporter takes), as render-picture.js
// does: { fps, reading, drawing, writing }.
async function timeExport(s, options, job) {
  const size = { w: options.width, h: options.height };
  const player = makePlayer(s, size, { audio: false, fine: true });
  const { canvas } = renderCanvas(size.w, size.h);
  const exporter = openExporter(options, job);
  const last = Math.floor(mediaLength(s) * CHECK_FPS) - 1;
  const clock = {};
  let writing = Promise.resolve();
  let [began, n] = [0, 0];
  player.start(0);
  try {
    await waitFor(() => player.frameReady(0), s, job);
    began = performance.now();
    for (; n < last && performance.now() - began < 2 * TIMED_MS; n++) {
      stopIfAsked(job);
      const t = n / CHECK_FPS + 1e-6;
      await clocked(clock, 'reading', () => waitFor(() => player.frameReady(t), s, job));
      await clocked(clock, 'drawing', () => player.drawFrameAt(t, canvas));
      await clocked(clock, 'writing', () => writing);
      await clocked(clock, 'drawing', () => {
        writing = exporter.writeCanvas(canvas); // the picture is fetched before this comes back
        writing.catch(() => {}); // reported by the await above, next time round
      });
    }
    await clocked(clock, 'writing', async () => {
      await writing;
      await exporter.finish(n / CHECK_FPS);
    });
    return perFrame(clock, performance.now() - began, n);
  } catch (e) {
    exporter.cancel();
    throw e;
  } finally {
    player.stop();
  }
}
