'use strict';
// Editing on the timeline, with the mouse and with the keyboard.
const { clip, press } = require('./places');

const mouse = [
  ['select by clicking', ({ clickAt }) => clickAt(['V1', 0.5])],
  ['add to the selection', ({ clickAt }) => clickAt(['A1', 1], 'Shift')],
  [
    'move a clip and snap it',
    async ({ key, drag }) => {
      await key('Escape');
      await drag(['V2', 4], ['V2', 5.3]);
    },
  ],
  ['move a clip to another track', ({ drag }) => drag(['V2', 7], ['V1', 11])],
  ['trim the start of a clip', ({ drag }) => drag(['V1', 0.03], ['V1', 0.8])],
  ['duplicate with Alt', ({ drag }) => drag(['A1', 2], ['A2', 3.1], 'Alt')],
  [
    'trim the end of a clip',
    async ({ key, page, drag }) => {
      await key('s');
      const end = await page.evaluate(() => {
        const c = window.__wavecut.tl.clips.at(-1);
        return [c.track, c.start + c.out - c.in - 0.04];
      });
      await drag(end, [end[0], end[1] - 1.1]);
    },
  ],
  [
    'cut tool',
    async ({ key, clickAt }) => {
      await key('c');
      await clickAt(['V1', 2.2]);
      await clickAt(['A1', 5], 'Shift');
    },
  ],
  [
    'push tool',
    async ({ key, drag }) => {
      await key('a');
      await drag(['V1', 5.2], ['V1', 6.7]);
      await key('v');
      await key('s');
    },
  ],
  ['drag the playhead on the ruler', ({ drag }) => drag('#tl-ruler', ['V1', 3])],
  [
    'see the video while dragging the playhead',
    async ({ page, placeOn }) => {
      const picture = () => page.evaluate(() => document.getElementById('canvas').toDataURL('image/jpeg', 0.3));
      const ruler = await page.locator('#tl-ruler').boundingBox();
      const move = async (t) => page.mouse.move((await placeOn(['V1', t])).x, ruler.y + ruler.height / 2);
      await move(1);
      await page.mouse.down();
      const seen = new Set();
      // Never at rest: the picture must not wait for that.
      for (let i = 0; seen.size < 6; i++) {
        if (i > 600) throw new Error(`only ${seen.size} pictures showed during the drag`);
        await move(1 + (i % 40) / 20);
        if (i % 5 === 0) seen.add(await picture());
      }
      await move(3);
      await page.mouse.up();
    },
  ],
  [
    'the timeline scrolls when the playhead is dragged to its edge',
    async ({ page, placeOn, drag, wait }) => {
      const ruler = await page.locator('#tl-ruler').boundingBox();
      const edge = await page.locator('#tl-scroll').boundingBox();
      await page.mouse.move((await placeOn(['V1', 3])).x, ruler.y + 5);
      await page.mouse.down();
      await page.mouse.move(edge.x + edge.width - 2, ruler.y + 5, { steps: 4 });
      await wait(() => document.getElementById('tl-scroll').scrollLeft > 100);
      await page.mouse.up();
      await page.evaluate(() => {
        document.getElementById('tl-scroll').scrollLeft = 0;
      });
      await drag('#tl-ruler', ['V1', 3]);
    },
  ],
  ['click empty space', ({ clickAt }) => clickAt(['V2', 9])],
];

const keyboard = [
  ['add and remove markers', press('Home', 'ArrowDown', 'm', 'ArrowDown', 'm', 'm')],
  ['cut at the playhead', press('Shift+ArrowRight', 'Control+k', 'Shift+ArrowRight', 'Control+Shift+k')],
  ['trim to the playhead, both ways', press('Shift+ArrowRight', 'q', 'Shift+ArrowRight', 'w')],
  ['mark a clip', press('x')],
  ['clear the marks', press('Control+Shift+x')],
  ['lift a range', press('Home', 'Shift+ArrowRight', 'i', 'Shift+ArrowRight', 'Shift+ArrowRight', 'o', ';')],
  ['extract a range', press('i', 'Shift+ArrowRight', 'Shift+ArrowRight', 'o', "'")],
  [
    'delete leaving a gap',
    async ({ clickAt, key }) => {
      await clickAt(['A1', 1]);
      await key('Delete');
    },
  ],
  [
    'delete and close the gap',
    async ({ click, key }) => {
      await click(clip(1));
      await key('Shift+Delete');
    },
  ],
  [
    'copy, paste and cut',
    async ({ click, key }) => {
      await click(clip(0));
      for (const k of ['Control+c', 'End', 'Control+v', 'Control+x', 'Control+v']) await key(k);
    },
  ],
  ['turn clips off and on', press('Shift+e', 'Control+a', 'Shift+e', 'Shift+e')],
  ['deselect all', press('Control+Shift+a')],
  ['default transitions', press('Home', 'Shift+d', 'End', 'Control+d', 'Control+Shift+d')],
];

module.exports = [...mouse, ...keyboard];
