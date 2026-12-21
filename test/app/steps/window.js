'use strict';
// Zooming, the shortcut list, project shapes, and moving panels around.
const { press } = require('./places');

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
];

module.exports = [...view];
