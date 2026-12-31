'use strict';
/* global prog, project, loudnessPanel, pitchTiles, roomEl, pitchY, trackById, layout, clipEnd, spotsOf, programSeek */
// The Sound space: the mixer, loudness, and repairing a noise in the pitch view.
const assert = require('node:assert');
const { namelessControls } = require('./names');
const { panelPlaces } = require('./places');

const undoSteps = (page) => page.evaluate(() => window.__oberon.tl.undo.length);
const strip = (id) => `.mx-strip[data-id="${id}"]`;

// Drags a box in the pitch view: seconds from..to, and low..high Hz.
async function dragBox(page, box) {
  const [x0, y0, x1, y1] = await page.evaluate(([from, to, low, high]) => {
    const r = roomEl.getBoundingClientRect();
    const { roomX } = window.__oberon;
    const y = (hz) => r.top + pitchY(hz, roomEl.clientHeight);
    return [r.left + roomX(from), y(high), r.left + roomX(to), y(low)];
  }, box);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2);
  await page.mouse.move(x1, y1);
  await page.mouse.up();
}

let before = null; // the undo steps, and the layout, to go back to
let clip = null; // the one put there for it

module.exports = [
  [
    'go into the Sound space and mix a track',
    async ({ page, key, click, wait }) => {
      before = { undo: await undoSteps(page), layout: await page.evaluate(() => layout.name) };
      // Something to hear, on a track that can be changed.
      clip = await page.evaluate(() => {
        const { tl, TRACKS, media, addClip } = window.__oberon;
        const free = TRACKS.find((t) => t.kind === 'audio' && !t.lock && !t.mute);
        const end = tl.clips.reduce((n, x) => Math.max(n, clipEnd(x)), 0);
        const c = addClip(
          media.find((m) => m.name === 'slow.wav'),
          free.id,
          end,
        );
        return { id: c.id, track: c.track, start: c.start };
      });
      const { track } = clip;
      await key('d');
      assert.ok(await page.locator('#sound-btn:has-text("Back to editing")').isVisible());
      assert.deepStrictEqual(await namelessControls(page), []);
      const fader = page.locator(`${strip(track)} .mx-fader`);
      await fader.press('PageDown');
      await fader.press('PageDown');
      assert.strictEqual(await page.evaluate((id) => trackById(id).level, track), -6);
      assert.strictEqual(await page.evaluate(() => document.activeElement.className), 'mx-fader');
      await click(`${strip(track)} .mx-add`);
      await click('.menu-item:has-text("Equalizer")');
      assert.ok(await page.locator('#fx-body .fx-card:has-text("Equalizer")').isVisible());
      await key('Space');
      await wait(
        (id) => prog.playing && parseFloat(document.querySelector(`${id} .mx-peak`).textContent) < 0,
        strip('mix'),
      );
      await key('Space');
      // Back to where nothing hangs on how long it played, or on how many effects there were.
      await key('Home');
      await key('Control+z');
    },
  ],
  [
    'a red light stays on where it was too loud, until it plays again',
    async ({ page, key, click, wait }) => {
      const untouched = await undoSteps(page);
      // An earlier step left another track soloed.
      await click(`${strip(clip.track)} [aria-label^="Solo"]`);
      const steps = await undoSteps(page);
      const lights = () => page.locator('#meter-over > .on').count();
      const mix = page.locator(`${strip('mix')} .mx-fader`);
      const playClip = async () => {
        await page.evaluate((t) => programSeek(t), clip.start);
        await key('Space');
        await wait(() => prog.playing);
      };
      for (let i = 0; i < 4; i++) await mix.press('PageUp');
      await playClip();
      await wait(() => document.querySelectorAll('#meter-over > .on').length === 2);
      await key('Space');
      await wait(() => !document.getElementById('meter').dataset.word);
      assert.strictEqual(await lights(), 2, 'they stay on once it stops');
      while ((await undoSteps(page)) > steps) await key('Control+z');
      await playClip();
      await wait(() => document.getElementById('meter').dataset.word === 'Good');
      assert.strictEqual(await lights(), 0, 'and go off when it plays without being too loud');
      await key('Space');
      while ((await undoSteps(page)) > untouched) await key('Control+z');
      await key('Home');
    },
  ],
  [
    'measure the loudness and make it right',
    async ({ page, key, click, wait }) => {
      await click('.dock-tab:has-text("Loudness")');
      assert.ok(
        !(await page.locator('#ld-numbers').isVisible()) || (await page.locator('#ld-whole').textContent()) !== '–',
      );
      await click('#ld-measure');
      await wait(() => !loudnessPanel.job && loudnessPanel.current());
      const steps = await undoSteps(page);
      await click('#ld-fix');
      await wait(() => !loudnessPanel.job);
      assert.strictEqual(await undoSteps(page), steps + 1);
      const now = await page.evaluate(() => loudnessPanel.current());
      assert.ok(now.peak <= -0.9, `peaks at ${now.peak}`);
      assert.ok(Math.abs(now.whole + 14) < 1.5, `loudness ${now.whole}`);
      assert.ok(await page.evaluate(() => project.volume !== 0 || project.effects.length > 0));
      await key('Control+z');
    },
  ],
  [
    'mend a spot in the pitch view and put it back',
    async ({ page, click, wait, key }) => {
      const { id, start } = clip;
      await page.evaluate((n) => {
        window.__oberon.openSoundPanel(window.__oberon.tl.clips.find((c) => c.id === n));
      }, id);
      const spots = () => page.evaluate((n) => spotsOf(window.__oberon.tl.clips.find((c) => c.id === n).effects), id);
      assert.ok(!(await page.locator('#snd-cut').isVisible()), 'nothing is picked, so nothing to cut out');
      await click('#snd-pitches');
      await wait(() => !pitchTiles.busy && pitchTiles.made.size > 0);
      await dragBox(page, [start + 1, start + 2, 400, 3000]);
      await click('#snd-spot-mend');
      const [[from, to, low, high, less]] = await spots();
      assert.ok(Math.abs(from - 1) < 0.1 && Math.abs(to - 2) < 0.1 && less === null);
      assert.ok(low > 300 && low < 500 && high > 2500 && high < 3500);
      await click('#snd-spot-back');
      assert.deepStrictEqual(await spots(), []);
      await click('#snd-pitches');
      const kept = ['Effects', 'Adjust', 'Media', 'Timeline'];
      const inside = await panelPlaces(page, kept);
      await click('.space-back:has-text("Back to editing")');
      assert.strictEqual(await page.evaluate(() => layout.name), before.layout);
      for (const [i, [title, x, y]] of (await panelPlaces(page, kept)).entries()) {
        const off = Math.max(Math.abs(x - inside[i][1]), Math.abs(y - inside[i][2]));
        assert.ok(off <= 2, `${title} moved ${off} pixels`);
      }
      while ((await undoSteps(page)) > before.undo) await key('Control+z');
      await key('Home');
    },
  ],
];
