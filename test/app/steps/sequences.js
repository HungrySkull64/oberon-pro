'use strict';
// Several sequences in one project: opening, placing one in another, playing and
// exporting that, and saving them all.
const assert = require('node:assert');
const path = require('node:path');
const { row } = require('./places');

const tab = (name) => `.seq-tab:has-text("${name}")`;
const isOn = (wait, name) => wait((n) => window.__wavecut.stage.now.name === n, name);
const names = (page) => page.evaluate(() => window.__wavecut.sequences.map((s) => s.name));

const lit = (page) =>
  page.waitForFunction(() => {
    const c = document.getElementById('canvas');
    const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let most = 0;
    for (let i = 0; i < px.length; i += 400) most = Math.max(most, px[i], px[i + 1], px[i + 2]);
    return most > 100;
  });

const making = [
  [
    'a new sequence',
    async ({ page, click, key, wait }) => {
      await key('Shift+Digit4');
      assert.ok(await page.locator('#seq-tabs').isHidden(), 'one sequence needs no tabs');
      await click('#bin-sequence');
      await isOn(wait, 'Sequence 2');
      assert.strictEqual(await page.locator('.seq-tab').count(), 2);
      assert.strictEqual(await page.locator('.tl-clip').count(), 0);
    },
  ],
  [
    'rename it by its tab',
    async ({ page, doubleClick, key, wait }) => {
      await doubleClick(`${tab('Sequence 2')} .seq-name`);
      await page.fill('.seq-rename', 'Intro');
      await key('Enter');
      await isOn(wait, 'Intro');
      assert.deepStrictEqual(await names(page), ['Sequence 1', 'Intro']);
    },
  ],
  [
    'two clips in it',
    async ({ drag, doubleClick }) => {
      await drag(row('two.mp4'), ['V1', 0]);
      await doubleClick(row('one.mp4'));
    },
  ],
  [
    'one more, with the first placed in it',
    async ({ page, key, drag, wait }) => {
      await key('Control+n');
      await isOn(wait, 'Sequence 3');
      await drag(row('Intro'), ['V1', 0]);
      await key('Home');
      await key('Shift+ArrowRight');
      await lit(page);
      assert.strictEqual(await page.locator('.tl-clip.sequence').count(), 2, 'its picture and its sound');
    },
  ],
];

const using = [
  [
    'a sequence can not go inside itself',
    async ({ click, drag, wait }) => {
      await drag(row('Sequence 3'), ['V2', 1]);
      await click(`${tab('Intro')} .seq-name`);
      await isOn(wait, 'Intro');
      await drag(row('Sequence 3'), ['V2', 1]);
    },
  ],
  [
    'a change in one shows where it is placed',
    async ({ page, key, click, drag, wait }) => {
      await key('Home');
      await click('.tl-clip.video >> nth=0');
      await key('Shift+e'); // the color bars, off
      await click(`${tab('Sequence 3')} .seq-name`);
      await isOn(wait, 'Sequence 3');
      await key('Home');
      await wait(() => {
        const c = document.getElementById('canvas');
        const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        return px.every((v, i) => i % 4 === 3 || v < 10);
      });
      await drag(row('photo.png'), ['V2', 5]);
      await key('Home');
    },
  ],
  [
    'play it across the cut inside',
    async ({ page, key, wait }) => {
      await page.evaluate(() => window.__wavecut.view.modes.timeline.seek(2.6));
      await key('Space');
      await wait(() => window.__wavecut.tl.playhead > 3.4);
      await lit(page);
      await key('Space');
      await key('Home');
    },
  ],
  [
    'export it with the sequence inside',
    async ({ page, dir, key, click, choose, wait }) => {
      const seek = (t) => page.evaluate((to) => window.__wavecut.view.modes.timeline.seek(to), t);
      await seek(2.5); // the cut inside is at 3 s, and the photo starts at 5 s
      await key('i');
      await seek(5.5);
      await key('o');
      await key('Control+m');
      assert.match(await page.inputValue('#ex-name'), / - Sequence 3$/);
      await choose('#ex-size', '720');
      await page.fill('#ex-name', 'nested');
      await click('#ex-go');
      await wait(() => ['done', 'failed'].includes(document.getElementById('export').dataset.stage));
      assert.strictEqual(await page.textContent('#ex-error'), '');
      const file = await page.getAttribute('#ex-result', 'title');
      await click('#export .ex-stage.done .ex-close');
      assert.ok(file.startsWith(dir), file);
      return file;
    },
  ],
  [
    'open it with a double-click, and go back',
    async ({ page, placeOn, click, wait }) => {
      const { x, y } = await placeOn(['V1', 1]);
      await page.mouse.dblclick(x, y);
      await isOn(wait, 'Intro');
      await click(`${tab('Sequence 3')} .seq-name`);
      await isOn(wait, 'Sequence 3');
    },
  ],
  [
    'put clips in a sequence of their own',
    async ({ page, key, wait }) => {
      await key('Control+a');
      await key('Shift+n');
      await wait(() => window.__wavecut.sequences.length === 4);
      await key('Home');
      assert.strictEqual(await page.locator('.tl-clip').count(), 2);
    },
  ],
  ['take that back', async ({ key }) => key('Control+z')],
];

const keeping = [
  [
    'delete one that is not in use',
    async ({ page, click, answer }) => {
      await click(row('Sequence 4'), { button: 'right' });
      await answer({ button: 0 });
      await click('.menu-item:has-text("Delete")');
      await page.waitForFunction(() => window.__wavecut.sequences.length === 3);
      await click(row('Intro'), { button: 'right' });
      await click('.menu-item:has-text("Delete")'); // placed in Sequence 3, so it stays
      assert.strictEqual((await names(page)).length, 3);
    },
  ],
  [
    'close a tab',
    async ({ page, click }) => {
      await click(`${tab('Sequence 1')} .seq-close`);
      assert.strictEqual(await page.locator('.seq-tab').count(), 2);
    },
  ],
  [
    'save and open them all',
    async ({ page, dir, key, answer, wait }) => {
      const edit = () =>
        page.evaluate(() => {
          const { sequences, stage, tl } = window.__wavecut;
          const clips = (s) => (s === stage.now ? tl.clips : s.work.clips);
          const plain = ({ m, effects, ...c }) => ({ ...c, m: m.name, effects: effects.length });
          return JSON.stringify([
            sequences.map((s) => [s.id, s.name, s.open, s.tracks, clips(s).map(plain)]),
            stage.now.name,
          ]);
        });
      const before = await edit();
      const file = path.join(dir, 'Several.wavecut');
      await answer({ save: file });
      await key('Control+Shift+s');
      const saved = () => window.__wavecut.work.name === 'Several' && !window.__wavecut.work.changed;
      await wait(saved);
      await key('Control+Alt+n');
      await wait(() => window.__wavecut.sequences.length === 1 && !window.__wavecut.work.busy);
      assert.ok(await page.locator('#seq-tabs').isHidden());
      await page.evaluate((f) => window.__wavecut.openProject(f), file);
      await wait(saved);
      await wait(() => window.__wavecut.media.every((m) => m.info && (!m.info.audio || m.peaks)));
      assert.strictEqual(await edit(), before);
      await key('Home');
    },
  ],
  [
    'double-click a sound to open it',
    async ({ page, placeOn, click, key, wait }) => {
      await click(`${tab('Intro')} .seq-name`);
      await isOn(wait, 'Intro');
      const { x, y } = await placeOn(['A1', 1]);
      await page.mouse.dblclick(x, y);
      await wait(() => document.getElementById('snd-view').clientWidth > 0);
      await key('Home');
    },
  ],
];

module.exports = [...making, ...using, ...keeping];
