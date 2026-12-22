'use strict';
// Zooming, the shortcut list, project shapes, and moving panels around.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { press, row } = require('./places');

// Right-clicks the preview and picks something from the menu.
const previewMenu = async ({ click }, label) => {
  await click('#frame', { button: 'right' });
  await click(`.menu-item:has-text("${label}")`);
};

const view = [
  ['zoom the timeline', press('Escape', '=', '=', '-', '\\')],
  [
    'zoom the picture',
    async ({ page, key }) => {
      await page.hover('#frame');
      await page.mouse.wheel(0, -300);
      await key('h');
    },
  ],
  ['step through frames', press('Home', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'Shift+ArrowRight')],
  ['shortcut list', press('?')],
  ['close the list', press('Escape')],
  ['vertical video', ({ choose }) => choose('#preset', '9:16')],
  ['fill the frame from the preview menu', (user) => previewMenu(user, 'Fill the frame')],
  ['fit it again', (user) => previewMenu(user, 'Fit in the frame')],
  ['undo both', press('Control+z', 'Control+z', 'Escape')],
  [
    'show and hide a guide',
    async (user) => {
      await previewMenu(user, 'Safe area');
      await user.wait(() => document.querySelector('.guide.safe'));
      await previewMenu(user, 'Safe area');
      await user.wait(() => !document.querySelector('.guide'));
    },
  ],
  [
    'lower the preview quality and raise it again',
    async ({ click, wait }) => {
      const pick = async (label, lines) => {
        await click('#v-quality');
        await click(`.menu-item:has-text("${label}")`);
        await wait((n) => document.getElementById('canvas').height === n, lines);
      };
      await pick('Low', 360);
      await pick('Automatic', 720);
    },
  ],
  [
    'save a picture of the edit',
    async (user) => {
      const file = path.join(user.dir, 'frame.png');
      await user.saveExportTo(file);
      await previewMenu(user, 'Save this picture');
      await user.wait(() => document.getElementById('hint').textContent === 'Saved frame.png');
      const png = fs.readFileSync(file);
      assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1920]);
    },
  ],
  [
    'look at a clip and go back with Escape',
    async ({ click, key }) => {
      await click(row('two.mp4'));
      await key('Escape');
    },
  ],
  [
    'another layout',
    async ({ click }) => {
      await click('#layout-btn');
      await click('.menu-item:has-text("Simple")');
    },
  ],
  ['drag a panel elsewhere', ({ drag }) => drag('.dock-tab:has-text("Adjust")', '#screen')],
  ['resize panels', ({ drag }) => drag('.dock-border.col', '#tl-ruler')],
  [
    'fill the window and go back',
    async ({ doubleClick }) => {
      await doubleClick('.dock-tab:has-text("Timeline")');
      await doubleClick('.dock-tab:has-text("Timeline")');
    },
  ],
  [
    'back to the first layout',
    async ({ click, choose }) => {
      await click('#layout-btn');
      await click('.menu-item:has-text("Edit")');
      await choose('#preset', '16:9');
    },
  ],
  [
    'Adjust sits beside Effects, left of the preview',
    async ({ page, click }) => {
      const left = async (name) => (await page.locator(`.dock-tab:has-text("${name}")`).boundingBox()).x;
      for (const layout of ['Cutting', 'Effects', 'Edit']) {
        await click('#layout-btn');
        await click(`.menu-item:has-text("${layout}") >> nth=0`);
        const [effects, adjust, preview] = [await left('Effects'), await left('Adjust'), await left('Preview')];
        assert.ok(effects < adjust && adjust < preview, `${layout}: ${effects}, ${adjust}, ${preview}`);
      }
    },
  ],
];

module.exports = [...view];
