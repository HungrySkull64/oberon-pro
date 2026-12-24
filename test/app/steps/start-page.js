'use strict';
// The start page, from the project menu: going back, opening a project and starting anew.
// What someone new sees is in ../first-time.js.
const assert = require('node:assert');
const path = require('node:path');
const { namelessControls } = require('./names');

const openIt = async ({ click, wait }) => {
  await click('#project-btn');
  await click('.menu-item:has-text("Start page")');
  await wait(() => !document.getElementById('start').hidden);
};
const shows = (page) => page.locator('#start').isVisible();
const name = (page) => page.evaluate(() => window.__oberon.work.name);
const settled = (wait) => wait(() => document.getElementById('start').hidden && !window.__oberon.work.busy);

module.exports = [
  [
    'look at the start page and go back to the edit',
    async (user) => {
      const { page, click, key } = user;
      const clips = () => page.evaluate(() => JSON.stringify(window.__oberon.tl.clips.map((c) => [c.id, c.start])));
      const before = await clips();
      await openIt(user);
      assert.deepStrictEqual(await namelessControls(page), []);
      await key('Control+a'); // the edit behind it is left alone
      await key('Delete');
      await click('#st-comfort');
      await key('Escape');
      assert.ok(await shows(page), 'closing the Accessibility window leaves the page');
      assert.ok(await page.evaluate(() => document.getElementById('dock').inert), 'and the edit still rests');
      await click('#st-back');
      assert.ok(!(await shows(page)));
      await openIt(user);
      await key('Escape');
      assert.ok(!(await shows(page)));
      assert.strictEqual(await clips(), before);
    },
  ],
  [
    'start a new video from the start page, and pick the project up again there',
    async (user) => {
      const { page, dir, click, answer, wait } = user;
      await answer({ save: path.join(dir, 'Last film.oberon') });
      await click('#project-btn');
      await click('.menu-item:has-text("Save as")');
      await wait(() => window.__oberon.work.name === 'Last film' && !window.__oberon.work.changed);
      await openIt(user);
      await page.evaluate(() => (window.__oberon.tl.markers = [...window.__oberon.tl.markers, 0.5]));
      await answer({ button: 2 });
      await click('#st-new');
      await wait(() => !window.__oberon.work.busy);
      assert.ok(await shows(page), 'Cancel stays on the page');
      await answer({ button: 1 });
      await click('#st-new');
      await settled(wait);
      assert.strictEqual(await name(page), 'Untitled project');
      assert.ok(!(await page.locator('#tour').isVisible()), 'the tour was offered before');
      await openIt(user);
      await click('.st-project:has-text("Last film")');
      await settled(wait);
      assert.strictEqual(await name(page), 'Last film');
      await wait(() => window.__oberon.media.every((m) => m.info && (!m.info.audio || m.peaks)));
    },
  ],
];
