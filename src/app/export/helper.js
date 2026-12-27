'use strict';
// The hidden window that exports while the person keeps editing (background.js): it takes the
// copy of the project it is given, makes the file as the editor would, and tells how it goes.
function takeOrder({ data, peaks }) {
  const p = unpackProject(data, KNOWN_PARTS);
  if (p.lost) throw new Error("Some clips couldn't be read. Try again without editing meanwhile.");
  placeWork(p);
  const known = new Map(peaks);
  for (const m of media) m.peaks = known.get(m.path);
  measureSequences();
}

function tellProgress(p, what) {
  const news = exportNews(exp.job, p, what);
  if (!news) return;
  ob.exportProgress(p);
  ob.background.tell({ stage: 'busy', p, ...news });
}

async function runHelper() {
  prepared.on = false; // nobody plays anything here
  const job = { stopped: false, started: performance.now(), shown: 0, progress: tellProgress };
  exp.job = job; // so that a stop is heard from the start
  try {
    const order = await ob.background.order();
    takeOrder(order);
    ob.background.tell({ stage: 'done', ...(await makeFile(order, job)) });
  } catch (e) {
    ob.background.tell(e instanceof ExportStopped ? { stage: 'stopped' } : { stage: 'failed', error: errorText(e) });
  }
}
