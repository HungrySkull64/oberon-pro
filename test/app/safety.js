'use strict';
/* global exportTo, background */
// Checks that no work is lost when the app closes or crashes. It starts the real
// app several times, as the same user.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openApp, answerDialogs } = require('./harness');

const addMedia = async ({ page, files }) => {
  await page.evaluate((f) => window.__oberon.addMedia(f), files.slice(0, 1));
  await page.waitForFunction(() => window.__oberon.media[0].info);
};
const closeWindow = ({ app }) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
const askedWhat = ({ app }) => app.evaluate(({ dialog }) => dialog.asked);
const gone = (opened) =>
  new Promise((resolve) => {
    opened.app.process().once('exit', resolve);
  });

// Closing while a video is made in the background: it stops, and leaves nothing behind.
async function closingHalfway() {
  const opened = await openApp();
  const { app, page, dir } = opened;
  try {
    await addMedia(opened);
    await page.evaluate((folder) => {
      const { addClip, media } = window.__oberon;
      for (let i = 0; i < 5; i++) addClip(media[0], 'V1', i * 4);
      exportTo.folder = folder;
    }, dir);
    await page.keyboard.press('Control+m');
    await page.click('#ex-background');
    await page.click('#ex-go');
    await page.waitForFunction(() => background.news?.p > 0.1);
    assert.ok(fs.readdirSync(dir).some((name) => name.includes('.exporting')));
    await answerDialogs(app, { button: 1 });
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBoxSync = () => 1;
    });
    const closed = gone(opened);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.isVisible())
        .close();
    });
    await closed;
    assert.ok(!fs.readdirSync(dir).some((name) => name.includes('.exporting') || name.startsWith('My edit')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

// Closing with unsaved work: Cancel stays, Save saves and closes.
async function closing(first) {
  await addMedia(first);
  await answerDialogs(first.app, { button: 2 });
  await closeWindow(first);
  await first.page.waitForFunction(() => !window.__oberon.work.busy);
  assert.match(await askedWhat(first), /Save your changes/);
  const file = path.join(first.dir, 'Closed.oberon');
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
  await third.page.waitForFunction(() => window.__oberon.media.length === 1 && window.__oberon.work.changed);
  // Saved at once, the copy has done its work.
  await answerDialogs(third.app, { button: 0, save: path.join(first.dir, 'Back.oberon') });
  await third.page.keyboard.press('Control+s');
  await third.page.waitForFunction(() => !window.__oberon.work.busy && !window.__oberon.work.changed);
  for (let i = 0; i < 50 && fs.existsSync(copy); i++) await third.page.waitForTimeout(100);
  assert.ok(!fs.existsSync(copy), 'it would be offered again');
  return third;
}

// Only the window dies: it opens again with the work, and doesn't ask twice.
async function windowCrashing({ app, page, files, dir }) {
  await page.evaluate((f) => window.__oberon.addMedia(f), files.slice(0, 2));
  const copy = path.join(dir, 'profile', 'unsaved-work.json');
  for (let i = 0; i < 200 && !fs.existsSync(copy); i++) await page.waitForTimeout(100);
  // The page can't be asked any more once it crashed, so the app process does it.
  const now = await app.evaluate(async ({ BrowserWindow, dialog }) => {
    const [win] = BrowserWindow.getAllWindows();
    const asked = [];
    dialog.showMessageBox = async (w, { message }) => {
      asked.push(message);
      return { response: 0 };
    };
    const loaded = new Promise((done) => {
      win.webContents.once('did-finish-load', done);
    });
    win.webContents.forcefullyCrashRenderer();
    await loaded;
    const look = 'window.__oberon.work.changed ? window.__oberon.media.length : 0';
    let count = 0;
    for (let i = 0; i < 100 && !count; i++) {
      await new Promise((done) => {
        setTimeout(done, 100);
      });
      count = await win.webContents.executeJavaScript(look);
    }
    return { asked, count };
  });
  assert.deepStrictEqual(now, { asked: ['Oberon Pro stopped unexpectedly.'], count: 2 });
}

module.exports = async function checkSafety() {
  const first = await openApp();
  let last = first;
  try {
    await closing(first);
    last = await crashing(first);
    await windowCrashing(last);
    await closingHalfway();
    console.log('✓ closing and crashing lose no work');
  } finally {
    await last.close();
  }
};
