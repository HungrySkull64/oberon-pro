'use strict';
// Runs the whole speed check, one part after another, and gives its results
// (see verdict.js). Pictures and copies made in the background wait meanwhile
// (playback/strips.js, media/light-copies.js), or they would be timed too.
const speedCheck = { job: null };

// What draws the effects, as the browser names it.
function graphicsCard() {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) return 'none';
  const about = gl.getExtension('WEBGL_debug_renderer_info');
  const name = cardName(String(gl.getParameter(about ? about.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

const checkExport = ({ part }, encoder) => ({
  ...{ output: part, format: 'h264', deep: false, quality: 'high', width: 1920, height: 1080 },
  ...{ fpsNum: CHECK_FPS, fpsDen: 1, audioRate: 48000, encoder },
});

// Both ways to make a video file: { processor, card, cardFailed }.
async function timeExports(edit, files, job) {
  const processor = await timeExport(edit, checkExport(files, 'processor'), job);
  const quiet = {
    get stopped() {
      return job.stopped;
    },
    progress() {},
  };
  const encoder = await chooseEncoder(checkExport(files), 'card', quiet);
  if (encoder === 'processor') return { processor, card: null, cardFailed: cardGaveUp };
  try {
    return { processor, card: { encoder, ...(await timeExport(edit, checkExport(files, encoder), job)) } };
  } catch (e) {
    if (!(e instanceof CardFailed)) throw e;
    return { processor, card: null, cardFailed: true };
  }
}

// job: { stopped, progress(0..1, what) }. Throws ExportStopped when stopped.
async function runSpeedCheck(job) {
  job.progress(0, 'Making test videos');
  const files = await ob.speedCheck.begin();
  stopIfAsked(job);
  const [hd, uhd] = await Promise.all(
    [files.videos.hd, files.videos.uhd].map(async (path) => checkMedia(path, await ob.probe(path))),
  );
  const edit = checkSequence(hd, typicalEdit);
  const inSize = (lines) => previewSize(1920, 1080, lines);
  const r = { computer: { ...files.computer, card: graphicsCard() }, play: {}, exact: {} };
  fxFailed = false;
  for (const [i, lines] of CHECK_LINES.entries()) {
    job.progress(0.2 + i * 0.1, 'Playing an edit');
    r.play[lines] = await timePlaying(edit, inSize(lines), job);
  }
  job.progress(0.6, 'Playing 4K');
  r.uhd = await timePlaying(uhd, inSize(720), job);
  job.progress(0.7, 'Stopping on frames');
  r.exact.hd = await timeStopping(hd, inSize(720), job);
  r.exact.uhd = await timeStopping(uhd, inSize(720), job);
  r.strip = await timeStrips(hd);
  job.progress(0.8, 'Exporting');
  const { cardFailed, ...exports } = await timeExports(edit, files, job);
  return { ...r, exports, cardFailed: !!cardFailed, effects: !fxFailed };
}

// The same with everything around it: background work waits, and the test files go.
async function checkSpeed(job) {
  const { effects } = quality;
  speedCheck.job = job;
  if (lightCopies.making) ob.lightCopy.stop();
  quality.effects = true; // they are part of what is timed
  try {
    return await runSpeedCheck(job);
  } finally {
    quality.effects = effects;
    speedCheck.job = null;
    await ob.speedCheck.end();
    fillStrips();
    makeLightCopies();
  }
}
