'use strict';
// Checks that no work is lost when the app closes or crashes. It starts the real
// app several times, as the same user.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openApp, answerDialogs } = require('./harness');

const addMedia = async ({ page, files }) => {
  await page.evaluate((f) => window.__wavecut.addMedia(f), files.slice(0, 1));
  await page.waitForFunction(() => window.__wavecut.media[0].info);
};
const closeWindow = ({ app }) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
const askedWhat = ({ app }) => app.evaluate(({ dialog }) => dialog.asked);
const gone = (opened) =>
  new Promise((resolve) => {
    opened.app.process().once('exit', resolve);
  });

// Closing with unsaved work: Cancel stays, Save saves and closes.
async function closing(first) {
  await addMedia(first);
  await answerDialogs(first.app, { button: 2 });
  await closeWindow(first);
  await first.page.waitForFunction(() => !window.__wavecut.work.busy);
  assert.match(await askedWhat(first), /Save your changes/);
  const file = path.join(first.dir, 'Closed.wavecut');
  await answerDialogs(first.app, { button: 0, save: file });
  const closed = gone(first);
  await closeWindow(first);
  await closed;
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).media.length, 1);
}

// The app dies with unsaved work: the next start offers it back.
async function crashing(first) {
  const second = await openApp({ again: first });
  await addMedia(second);
  const copy = path.join(first.dir, 'profile', 'unsaved-work.json');
  for (let i = 0; i < 200 && !fs.existsSync(copy); i++) await second.page.waitForTimeout(100);
  await second.kill();
  assert.ok(fs.existsSync(copy), 'a safety copy was made');
  const third = await openApp({ again: first, answers: { button: 0 } });
  await third.page.waitForFunction(() => window.__wavecut.media.length === 1 && window.__wavecut.work.changed);
  return third;
}

module.exports = async function checkSafety() {
  const first = await openApp();
  let last = first;
  try {
    await closing(first);
    last = await crashing(first);
    console.log('✓ closing and crashing lose no work');
  } finally {
    await last.close();
  }
};
