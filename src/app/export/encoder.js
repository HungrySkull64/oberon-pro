'use strict';
// Which encoder makes the video: the graphics card's when it proves itself in a
// short trial (engine/core/src/trial.rs), or else the processor. Also the
// export's way of handing pictures to the engine without ever getting stuck.
const CARD_STUCK_MS = 60000; // a driver this quiet about one frame won't come back

// The card gave up during an export. The processor can still do all of it.
class CardFailed extends Error {}

const cardTrials = new Map(); // settings -> the encoder that passed
let cardGaveUp = false; // it failed an export: not asked again until the app restarts

// Waits for `work`, but gives up when the export is stopped, or after `limit` ms.
async function unlessStopped(work, job, limit = Infinity) {
  let over = false;
  const watch = async () => {
    const t0 = performance.now();
    while (!over) {
      if (job.stopped) throw new ExportStopped();
      if (performance.now() - t0 > limit) throw new Error('The graphics card stopped answering');
      await pause(50);
    }
  };
  try {
    return await Promise.race([work, watch()]);
  } finally {
    over = true;
  }
}

// `o`: what wc.createExporter takes. `scratch`: a file the trial may write.
async function chooseEncoder(o, wanted, scratch, job) {
  if (wanted !== 'card' || cardGaveUp || !EXPORT_FORMATS[o.format].card) return 'processor';
  const key = [o.format, o.quality, o.width, o.height, o.fpsNum, o.fpsDen].join();
  if (!cardTrials.has(key)) {
    job.progress(0, 'Checking your graphics card');
    cardTrials.set(key, await unlessStopped(wc.pickEncoder(o, scratch), job));
  }
  return cardTrials.get(key);
}

function giveUpOnCard(job) {
  cardGaveUp = true;
  job.gaveUp = true;
  job.encoder = 'processor';
  job.started = performance.now(); // so the time left is right
}

// The engine's exporter, with trouble on a card told apart from other trouble.
function openExporter(o, job) {
  const card = o.encoder !== 'processor';
  const x = wc.createExporter(o);
  const guard = async (work, limit) => {
    try {
      return await unlessStopped(work, job, limit);
    } catch (e) {
      throw card && !(e instanceof ExportStopped) ? new CardFailed(errorText(e)) : e;
    }
  };
  return {
    writeCanvas: (canvas) => guard(x.writeCanvas(canvas), card ? CARD_STUCK_MS : Infinity),
    async finish(seconds) {
      await guard(x.finish());
      if (!card) return;
      const made = await guard(wc.probe(o.output));
      if (!made.video || !(Math.abs(made.duration - seconds) < 0.5))
        throw new CardFailed('The video came out incomplete');
    },
    cancel: () => x.cancel(),
  };
}
