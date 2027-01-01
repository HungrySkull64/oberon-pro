'use strict';
// A style kit: kept from one project, put on another with one click, and its colors.
const assert = require('node:assert');
const { namelessControls } = require('./names');

const KIT = '.menu-item:has(.kit-picture):has-text("My channel")';
const newProject = async ({ answer, key, wait }) => {
  await answer({ button: 1 }); // nothing to save
  await key('Control+Alt+n');
  await wait(() => window.__oberon.work.name === 'Untitled project' && !window.__oberon.work.busy);
};
const openKits = async (click) => {
  await click('#project-btn');
  await click('.menu-item:has-text("Style kits")');
};
const pickFrom = (label) => `.fx-row:has(.fx-label:text-is("${label}"))`;
const addFilm = async ({ page, files, wait }) => {
  await page.evaluate((f) => window.__oberon.addMedia([f]), files[1]);
  await wait(() => window.__oberon.media.length === 1 && window.__oberon.media[0].peaks);
  await page.evaluate(() => window.__oberon.addClip(window.__oberon.media[0], 'V1', 0));
};
// Every picture clip: what it is, and its look.
const styles = (page) =>
  page.evaluate(() =>
    window.__oberon.tl.clips
      .filter((c) => c.track.startsWith('V'))
      .map(({ m, effects }) =>
        m.kind === 'made'
          ? [effects[0].params.words, effects[0].params.weight, effects[0].params.fill]
          : effects.map((e) => e.type),
      ),
  );

module.exports = [
  [
    'keep the style of an edit as a kit',
    async (user) => {
      const { page, key, click, choose, wait } = user;
      await newProject(user);
      await openKits(click);
      await click('.menu-input');
      await page.keyboard.type('Empty');
      await key('Enter');
      assert.match(await page.textContent('#hint'), /no style here yet/);
      await addFilm(user);
      await key('Escape');
      await key('g');
      await click('.look-use:has-text("Teal and amber")');
      await key('g');
      // The panels settle in the next frame, sooner than a person can press a key.
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await key('t');
      await wait(() => document.activeElement.classList.contains('fx-words'));
      await page.keyboard.type('Hello');
      await key('Escape');
      await choose(`${pickFrom('Weight')} select`, '900');
      await choose(`${pickFrom('Fill')} select`, 'gradient');
      await openKits(click);
      await click('.menu-input');
      await page.keyboard.type('My channel');
      await key('Enter');
      assert.match(await page.textContent('#hint'), /^Kept "My channel" with your text and color look/);
      assert.ok((await page.locator('.kit-color').count()) > 2, 'its colors are beside every color');
      assert.deepStrictEqual(await namelessControls(page), []);
    },
  ],
  [
    'put the kit on another project with one click, and take it off with undo',
    async (user) => {
      const { page, key, click, wait } = user;
      await newProject(user);
      assert.strictEqual(await page.locator('.kit-color').count(), 0);
      await addFilm(user);
      await key('Escape');
      await key('t');
      await wait(() => document.activeElement.classList.contains('fx-words'));
      await page.keyboard.type('Another');
      await key('Escape');
      const before = await styles(page);
      await openKits(click);
      await click(KIT);
      const after = await styles(page);
      assert.deepStrictEqual(after, [
        ['wheels', 'huecurves'],
        ['Another', '900', 'gradient'],
      ]);
      await key('Control+z');
      assert.deepStrictEqual(await styles(page), before);
      await key('Control+Shift+z');
      assert.deepStrictEqual(await styles(page), after);
    },
  ],
  [
    'new text starts in the style of the kit, and its colors are one click away',
    async ({ page, key, click, wait }) => {
      await key('End');
      await key('t');
      await wait(() => document.activeElement.classList.contains('fx-words'));
      await key('Escape');
      assert.deepStrictEqual((await styles(page)).at(-1), ['Your text', '900', 'gradient']);
      const color = page.locator(`${pickFrom('Color')} input[type=color]`);
      const swatch = page.locator(`${pickFrom('Color')} .kit-color`).last();
      const wanted = (await swatch.getAttribute('aria-label')).split(': ')[1];
      assert.notStrictEqual(await color.inputValue(), wanted);
      await swatch.click();
      assert.strictEqual(await color.inputValue(), wanted);
      await click('#t-undo');
    },
  ],
  [
    'forget the kit, and go back to the project from before',
    async ({ page, click, wait }) => {
      await openKits(click);
      await click('.menu-item:has-text("Forget a kit")');
      await click('.menu-item:has-text("My channel")');
      await openKits(click);
      assert.strictEqual(await page.locator(KIT).count(), 0);
      await page.keyboard.press('Escape');
      await click('#project-btn');
      await click('.menu-item:has-text("Start page")');
      await wait(() => !document.getElementById('start').hidden);
      await click('.st-project:has-text("Last film")');
      await wait(() => window.__oberon.work.name === 'Last film' && !window.__oberon.work.busy);
    },
  ],
];
