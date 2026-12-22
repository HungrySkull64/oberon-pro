'use strict';
// Drop-down lists, used by hand: the open list has the app's colours and its own keys.
const assert = require('node:assert');

const FONT = '.fx-row:has(.fx-label:text-is("Font")) select';
const isOpen = (page, selector) => page.locator(selector).evaluate((list) => list.matches(':open'));

module.exports = [
  [
    'open a list and see the colours of the app',
    async ({ page, click, key }) => {
      await click('#preset');
      const [back, words] = await page.locator('#preset').evaluate((list) => {
        const style = getComputedStyle(list, '::picker(select)');
        return [style.backgroundColor, getComputedStyle(list.options[1]).color];
      });
      assert.deepStrictEqual([back, words], ['rgb(19, 19, 29)', 'rgb(232, 232, 242)']);
      const light = await page.evaluate(() =>
        [...document.querySelectorAll('input, select, textarea')]
          .filter((el) => getComputedStyle(el).colorScheme !== 'dark')
          .map((el) => el.id || el.className),
      );
      assert.deepStrictEqual(light, [], 'the system would draw these in white');
      await key('Escape');
      assert.strictEqual(await isOpen(page, '#preset'), false);
      await page.locator('#preset').blur(); // the keys are for the edit again
    },
  ],
  [
    'pick from a list in the Export window with the keys',
    async ({ page, click, key }) => {
      await key('Control+m');
      const list = page.locator('#ex-size');
      const before = await list.inputValue();
      await click('#ex-size');
      await key('ArrowDown');
      await key('Escape');
      assert.ok(await list.isVisible(), 'Escape closed the window, not only the list');
      assert.strictEqual(await list.inputValue(), before);
      await click('#ex-size');
      await key('ArrowDown');
      await key('Enter');
      assert.notStrictEqual(await list.inputValue(), before);
      await list.selectOption(before);
      await key('Escape');
      assert.ok(!(await list.isVisible()));
    },
  ],
  [
    'pick a font with the mouse and undo it',
    async ({ page, click, key }) => {
      await key('Home');
      await click('#t-text');
      const list = page.locator(FONT).first();
      await click(FONT);
      await page.waitForTimeout(500); // the computer's own fonts arrive
      const option = list.locator('option:not(:checked)').first();
      const name = await option.getAttribute('value');
      await option.click();
      assert.strictEqual(await list.inputValue(), name);
      await key('Control+z');
      await key('Control+z');
    },
  ],
];
