'use strict';
// Saving the project, starting a new one, and opening it again.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { row } = require('./places');

const FILE = 'My film.oberon';

// The whole edit as text, to see that nothing is lost on the way to disk.
const edit = (page) =>
  page.evaluate(() => {
    const { tl, TRACKS, media, binFolders, project } = window.__oberon;
    const { clips, markers, markIn, markOut, playhead, zoom } = tl;
    const plain = clips.map(({ m, effects, ...c }) => ({
      ...c,
      m: m.name,
      effects: effects.map((e) => ({ ...e, id: 0 })),
    }));
    const bin = media.map((m) => [m.name, m.kind, m.folder, m.markIn ?? null, m.markOut ?? null]);
    return JSON.stringify([plain, TRACKS, markers, markIn, markOut, playhead, zoom, bin, binFolders, project]);
  });
const settled = (wait) => wait(() => !window.__oberon.work.busy);
const isOpen = (wait, name) =>
  wait((n) => !window.__oberon.work.busy && window.__oberon.work.name === n && !window.__oberon.work.changed, name);
const ready = (wait) => wait(() => window.__oberon.media.every((m) => m.info && (!m.info.audio || m.peaks)));

let before;

module.exports = [
  [
    'save the project',
    async ({ page, dir, key, answer, wait }) => {
      await key('Shift+Digit4');
      before = await edit(page);
      await answer({ save: path.join(dir, 'My film') });
      await key('Control+s');
      await isOpen(wait, 'My film');
      assert.ok(fs.existsSync(path.join(dir, FILE)), 'the file has its ending');
      assert.ok(!fs.readFileSync(path.join(dir, FILE), 'utf8').includes(path.basename(dir)), 'it names no folders');
      assert.strictEqual(await page.locator('#project-btn.changed').count(), 0);
    },
  ],
  [
    'start a new project',
    async ({ key, wait }) => {
      await key('Control+Alt+n');
      await isOpen(wait, 'Untitled project');
    },
  ],
  [
    'open it from the recent list',
    async ({ page, click, wait }) => {
      await click('#project-btn');
      await click('.menu-item:has-text("My film")');
      await isOpen(wait, 'My film');
      await ready(wait);
      assert.strictEqual(await edit(page), before, 'everything came back');
    },
  ],
  [
    'change it, then go back without saving',
    async ({ page, dir, key, answer, wait }) => {
      await key('Home');
      await key('m');
      await answer({ open: path.join(dir, FILE), button: 2 });
      await key('Control+o');
      await settled(wait);
      assert.ok(await page.evaluate(() => window.__oberon.work.changed), 'Cancel keeps the changes');
      await answer({ open: path.join(dir, FILE), button: 1 });
      await key('Control+o');
      await isOpen(wait, 'My film');
      await ready(wait);
      assert.strictEqual(await edit(page), before);
    },
  ],
  [
    'open a project from when the app was called WaveCut Pro',
    async ({ page, dir, answer, key, wait }) => {
      const older = path.join(dir, 'Older.wavecut');
      const data = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'));
      fs.writeFileSync(older, JSON.stringify({ ...data, app: 'WaveCut Pro' }));
      const open = async (file, name) => {
        await answer({ open: file });
        await key('Control+o');
        await isOpen(wait, name);
        await ready(wait);
        assert.strictEqual(await edit(page), before);
      };
      await open(older, 'Older');
      await open(path.join(dir, FILE), 'My film');
    },
  ],
  [
    'collect it into one folder',
    async ({ page, dir, click, answer, wait }) => {
      await click('#project-btn');
      await click('.menu-item:has-text("Collect into one folder")');
      await wait(() => !document.getElementById('collect').hidden);
      const out = path.join(dir, 'collected');
      fs.mkdirSync(out);
      await answer({ open: out });
      await click('#co-go');
      await wait(() => document.getElementById('collect').dataset.stage === 'done');
      await click('#collect .ex-stage.done .ex-close');
      const copy = path.join(out, 'My film', FILE);
      const { media } = JSON.parse(fs.readFileSync(copy, 'utf8'));
      assert.ok(
        media.length &&
          media.every((m) => m.near.startsWith('Media/') && fs.existsSync(path.join(out, 'My film', m.near))),
      );
      const file = await page.evaluate(() => window.__oberon.work.file);
      assert.strictEqual(file, path.join(dir, FILE), 'the project that was open still is');
    },
  ],
  [
    'stop before a missing file has started',
    async ({ page, dir, click, wait }) => {
      const moved = path.join(dir, 'moved');
      fs.mkdirSync(moved);
      for (const f of ['one.mp4', 'song.wav']) fs.renameSync(path.join(dir, f), path.join(moved, f));
      await page.evaluate((f) => window.__oberon.openProject(f), path.join(dir, FILE));
      await isOpen(wait, 'My film');
      assert.strictEqual(await page.textContent('#bin-missing'), '2 files missing · Find…');
      await click(row('one.mp4')); // nothing to show, and nothing breaks
      await page.keyboard.press('Space');
      await page.waitForTimeout(500);
      await page.keyboard.press('Space');
      await page.waitForTimeout(1500); // as long as playing waits for a file
      assert.ok(!(await page.evaluate(() => window.__oberon.view.modes.timeline.playing())), 'it stayed stopped');
      await page.keyboard.press('Home');
    },
  ],
  [
    'find media that was moved',
    async ({ page, dir, click, answer, wait }) => {
      const moved = path.join(dir, 'moved');
      await answer({ open: path.join(moved, 'one.mp4') });
      await click('#bin-missing');
      await wait(() => window.__oberon.media.every((m) => !m.missing && !m.error));
      await ready(wait);
    },
  ],
];
