'use strict';
// Effects and transitions: adding, changing, ordering and copying them.
const assert = require('node:assert');
const { clip, effect } = require('./places');

const effects = [
  [
    'add effects by double-click',
    async ({ click, doubleClick }) => {
      await click(clip(0));
      for (const e of ['Transform', 'Blur', 'Glow']) await doubleClick(effect(e));
    },
  ],
  [
    'drag a slider',
    async ({ page }) => {
      const box = await page.locator('.fx-card:has-text("Blur") .fx-slider').first().boundingBox();
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
      // A set distance, not onto another control: where those are depends on the fonts.
      const value = await page.locator('.fx-card:has-text("Transform") .fx-val').first().boundingBox();
      const y = value.y + value.height / 2;
      await page.mouse.move(value.x + 20, y);
      await page.mouse.down();
      await page.mouse.move(value.x - 70, y, { steps: 6 });
      await page.mouse.up();
    },
  ],
  [
    'type a value and reset another',
    async ({ click, type }) => {
      await click('.fx-card:has-text("Transform") .fx-row:has-text("Size") .fx-val');
      await type('.fx-card:has-text("Transform") .fx-row:has-text("Size") .fx-val', '80');
      await click('.fx-card:has-text("Transform") .fx-row:has-text("Across") .fx-label', { force: true });
      await click('.fx-card:has-text("Transform") .fx-row:has-text("Across") .fx-reset');
    },
  ],
  [
    'reorder, switch off and remove',
    async ({ page, click }) => {
      await page.dragAndDrop('.fx-card:has-text("Glow") .fx-head', '.fx-card:has-text("Transform")', {
        targetPosition: { x: 20, y: 5 },
      });
      await click('.fx-card:has-text("Blur") .fx-dot');
      await click('.fx-card:has-text("Transform") [title="Remove"]');
    },
  ],
  ['drag an effect onto a clip', ({ page }) => page.dragAndDrop(effect('Invert'), clip(1))],
  [
    'paste effects',
    async ({ click, key }) => {
      await click(clip(0));
      await key('Control+c');
      await click(clip(1));
      await key('Control+Alt+v');
    },
  ],
  [
    'sound effects',
    async ({ click, doubleClick }) => {
      await click('.lib-tabs button:has-text("Sound")');
      for (const g of ['Volume', 'Rooms', 'better']) await click(`.lib-group-head:has-text("${g}")`);
      await click('.tl-clip.video:has-text("two.mp4") >> nth=1');
      await doubleClick(effect('Echo'));
      await doubleClick(effect('Volume'));
    },
  ],
  [
    'a sound effect dropped on the picture goes to its sound',
    ({ page }) => page.dragAndDrop(effect('Room'), '.tl-clip.video:has-text("two.mp4") >> nth=1'),
  ],
  [
    'try ready-made settings and save your own',
    async ({ click, type }) => {
      await click('.fx-card:has-text("Echo") .fx-looks [title="Try the next one"]');
      await click('.fx-card:has-text("Echo") .fx-look');
      await type('.menu-input', 'My echo');
      await click('.fx-card:has-text("Room") .fx-look');
      await click('.menu >> text=Cathedral');
    },
  ],
  [
    'drag a point on an equalizer',
    async ({ page, doubleClick }) => {
      await doubleClick(effect('Equalizer'));
      const dot = page.locator('.fx-graph-dot').nth(1);
      await dot.scrollIntoViewIfNeeded();
      const { x, y } = await dot.boundingBox();
      await page.mouse.move(x + 6, y + 6);
      await page.mouse.down();
      await page.mouse.move(x + 26, y - 20, { steps: 4 });
      await page.mouse.up();
    },
  ],
  [
    'drag a transition onto a clip',
    async ({ page, click }) => {
      await click('.lib-tabs button:has-text("Transitions")');
      await click('.lib-group-head:has-text("Shapes and wipes")');
      await page.dragAndDrop(effect('Wipe'), clip(0), { targetPosition: { x: 12, y: 20 } });
    },
  ],
  ['change its direction', ({ choose }) => choose('.fx-card.trans .fx-choice >> nth=1', 'up')],
  [
    'give it another style, a ready-made setting and one of its own',
    async ({ page, click, choose, type }) => {
      const card = '.fx-card.trans';
      await choose(`${card} .fx-row:has-text("Style") .fx-choice`, 'shape');
      await click(`${card} .fx-look`);
      await click('.menu >> text=Many hearts');
      await type(`${card} .fx-row:has-text("How many") .fx-val`, '3');
      await click(`${card} .fx-area-title:has-text("Edge")`);
      await type(`${card} .fx-row:has-text("Line on the edge") .fx-val`, '4');
      assert.ok(await page.locator(`${card} .fx-row:has-text("Line color")`).isVisible(), 'a line has a color');
      await click(`${card} .fx-look`);
      assert.ok(await page.locator('.menu >> text=Standard').isVisible());
      await page.keyboard.press('Escape');
    },
  ],
  [
    'find an effect',
    async ({ click, page }) => {
      await click('.lib-tabs button:has-text("Video")');
      await page.fill('.lib-find', 'blur');
    },
  ],
  [
    'change a setting over time',
    async ({ click, type, key }) => {
      const radius = '.fx-card:has-text("Blur") .fx-row:has-text("Radius")';
      await click(clip(0));
      await key('Home');
      await click(`${radius} .fx-key`, { button: 'right' });
      await click('.menu >> text=0px to 200px');
      await key('Shift+ArrowRight');
      await type(`${radius} .fx-val`, '40');
      await key('Control+ArrowLeft');
    },
  ],
  [
    'move the playhead and keyframes in a lane, and the preview with it',
    async ({ page, key }) => {
      const lane = page.locator('.fx-card:has-text("Blur") .fx-lane').first();
      const picture = () => page.evaluate(() => document.getElementById('canvas').toDataURL());
      const now = () =>
        lane.evaluate((el) => ({
          t: parseFloat(el.querySelector('.fx-lane-head').style.left),
          v: parseFloat(el.previousElementSibling.querySelector('.fx-val').value),
          on: !!el.querySelector('.fx-dot-key.here'),
        }));
      const before = { ...(await now()), picture: await picture() };
      const { x, y, width, height } = await lane.boundingBox();
      await page.mouse.move(x + width * 0.5, y + height - 3);
      await page.mouse.down();
      await page.mouse.move(x + width * 0.9, y + height - 3, { steps: 4 });
      const there = await now();
      assert.ok(there.t > before.t && there.v !== before.v, 'the slider goes with the playhead');
      await page.waitForFunction((was) => document.getElementById('canvas').toDataURL() !== was, before.picture);
      await page.mouse.up();
      const dot = await lane.locator('.fx-dot-key').last().boundingBox();
      const middle = [dot.x + dot.width / 2, dot.y + dot.height / 2];
      await page.mouse.move(...middle);
      await page.mouse.down();
      assert.ok((await now()).on, 'pressing a keyframe goes to it');
      await page.mouse.move(middle[0] - width * 0.1, middle[1] + 400, { steps: 4 });
      const moved = await now();
      assert.ok(moved.on && moved.v === 0, 'the playhead goes with a dragged keyframe');
      await page.mouse.up();
      await key('Control+z');
      await key('Home');
    },
  ],
  [
    'move an effect on the picture',
    async ({ page, click, key, doubleClick }) => {
      await page.fill('.lib-find', '');
      await click('.tl-clip.video:has-text("one.mp4")');
      for (const k of ['Home', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown']) await key(k);
      await doubleClick(effect('Twirl'));
      const { x, y } = await page.locator('.fx-spot').boundingBox();
      await page.mouse.move(x + 8, y + 8);
      await page.mouse.down();
      // Past the picture's corner, where it stops at 0. How large the picture is
      // drawn differs a little from one computer to the next.
      const picture = await page.locator('#canvas').boundingBox();
      await page.mouse.move(picture.x - 6, picture.y - 6, { steps: 4 });
      await page.mouse.up();
    },
  ],
  [
    'click a transition, make it shorter and slide it over the cut',
    async ({ page, click, key }) => {
      // A cut a second before the end of the clip, with a dissolve over it.
      await click('.tl-clip.video:has-text("one.mp4")');
      for (const k of ['ArrowDown', 'ArrowDown', ...Array(6).fill('Shift+ArrowLeft'), 'Control+k', 'Control+d'])
        await key(k);
      const grip = page.locator('.tl-clip.video:has-text("one.mp4") .tl-trans.cross.in .tl-trans-grip').last();
      await grip.click();
      const drag = async (from, by) => {
        const { x, y, width, height } = await grip.boundingBox();
        await page.mouse.move(from === 'edge' ? x + width - 2 : x + width / 2, y + height / 2);
        await page.mouse.down();
        await page.mouse.move((from === 'edge' ? x + width - 2 : x + width / 2) + by, y + height / 2, { steps: 4 });
        await page.mouse.up();
      };
      await drag('edge', -10);
      await drag('middle', 4);
    },
  ],
  ['change how it runs', ({ choose }) => choose('.fx-card.trans .fx-row:has-text("Runs") .fx-choice', 'soft')],
  [
    'pick a transition from its right-click menu, by group',
    async ({ page, click }) => {
      const grip = page.locator('.tl-clip.video:has-text("one.mp4") .tl-trans.cross.in .tl-trans-grip').last();
      await grip.click({ button: 'right' });
      await click('.menu >> text=Depth');
      await click('.menu >> text=Cube');
      assert.match(await page.locator('.fx-title').textContent(), /Cube/);
    },
  ],
  ['delete only the transition', ({ key }) => key('Delete')],
  [
    'rescue a recording, set up by listening to it',
    async ({ page, click, doubleClick, key }) => {
      await click('.tl-clip.audio:has-text("song.wav") >> nth=-1');
      await click('.lib-tabs button:has-text("Sound")');
      await doubleClick(effect('Rescue Recording'));
      await page.waitForFunction(() =>
        document.getElementById('hint').textContent.startsWith('Rescue Recording set up'),
      );
      // What it hears depends a little on the FFmpeg that reads the sound, so it is
      // taken off again before the edit is written down.
      await key('Control+z');
    },
  ],
  [
    'see what an effect does by pointing at it',
    async ({ page, click }) => {
      const picture = (name) => page.locator(`${effect(name)} canvas`).evaluate((c) => c.toDataURL());
      const watch = async (tab, name) => {
        await click(`.lib-tabs [data-tab="${tab}"]`);
        await page.fill('.lib-find', name);
        await page.mouse.move(5, 5);
        const still = await picture(name);
        await page.locator(effect(name)).hover();
        await page.waitForTimeout(600);
        const moved = await picture(name);
        await page.waitForTimeout(300);
        assert.notStrictEqual(moved, still);
        assert.notStrictEqual(await picture(name), moved);
        await page.mouse.move(5, 5);
        await page.waitForTimeout(100);
        assert.strictEqual(await picture(name), still);
      };
      await watch('audio', 'Pan');
      await watch('video', 'Twirl');
      await page.fill('.lib-find', '');
      await click('.lib-tabs [data-tab="audio"]');
    },
  ],
];

module.exports = [...effects];
