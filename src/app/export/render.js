'use strict';
// Rendering the timeline to a file. Every frame is drawn by the preview's own
// code (layersAt, composite, mixedEdit), only at full size and never in a
// hurry: each picture is waited for, so nothing is skipped however slow the
// computer. First all the sound is mixed to a temporary file (render-sound.js),
// then the pictures go to the engine's Exporter one by one (render-picture.js).
const RENDER_SOUND_SHARE = 0.05; // of the progress bar
const RENDER_STUCK_MS = 60000;

class ExportStopped extends Error {}

// Waits until ready() is true, giving up if a file can't be read at all.
async function waitFor(ready, m, job) {
  const t0 = performance.now();
  while (!ready()) {
    if (job.stopped) throw new ExportStopped();
    if (performance.now() - t0 > RENDER_STUCK_MS) throw new Error(`${m.name} stopped responding`);
    await pause(1);
  }
}

// Renders [from, to) of the timeline. `o`: { format, quality, size: { w, h }, rate,
// encoder, part, sound } with the two paths from the app. `job`: { stopped, progress(0..1, what, canvas) },
// and is told which encoder made it, and gaveUp if a card failed on the way.
async function renderToFile(o, from, to, job) {
  const f = EXPORT_FORMATS[o.format];
  brokenOff.clear();
  const frames = frameCount(to - from, o.rate);
  const seconds = f.video ? (frames * o.rate.den) / o.rate.num : to - from;
  const clips = clipsNear(from, to).filter((c) => hasSound(c) && visibleFrom(c) < to && visibleTo(c) > from);
  if (!f.video && !clips.length) throw new Error('There is no sound to export here');
  const share = f.video ? RENDER_SOUND_SHARE : 0.9;
  if (clips.length) {
    await renderSound(from, Math.round(seconds * AUDIO_RATE), o.sound, {
      get stopped() {
        return job.stopped;
      },
      progress: (p, what) => job.progress(p * share, what),
    });
  }
  const options = {
    output: o.part,
    format: f.codec || o.format,
    deep: !!f.deep,
    quality: o.quality,
    width: o.size.w,
    height: o.size.h,
    fpsNum: o.rate.num,
    fpsDen: o.rate.den,
    audio: clips.length ? o.sound : undefined,
    audioRate: project.soundRate,
  };
  const encoder = await chooseEncoder(options, o.encoder, job);
  if (f.card) job.encoder = encoder;
  try {
    await renderVideo({ ...options, encoder }, from, frames, o, job, share);
  } catch (e) {
    if (!(e instanceof CardFailed)) throw e;
    // Start over without the card, rather than lose the export.
    giveUpOnCard(job);
    await renderVideo({ ...options, encoder: 'processor' }, from, frames, o, job, share);
  }
}

// Draws and writes the whole file with one encoder. Sound only: just writes it.
async function renderVideo(options, from, frames, o, job, share) {
  const exporter = openExporter(options, job);
  try {
    if (EXPORT_FORMATS[o.format].video) {
      await renderPicture(exporter, from, frames, o.rate, o.size, {
        get stopped() {
          return job.stopped;
        },
        progress: (p, what, cv) => job.progress(share + p * (1 - share), what, cv),
      });
    }
    job.progress(1, 'Finishing the file');
    await exporter.finish((frames * o.rate.den) / o.rate.num);
  } catch (e) {
    exporter.cancel();
    throw e;
  }
}
