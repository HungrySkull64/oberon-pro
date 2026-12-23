'use strict';
// The Accessibility window, and a name on every control for screen readers.
const assert = require('node:assert');

const CONTROLS = new Set(['button', 'checkbox', 'combobox', 'menuitem', 'menuitemcheckbox', 'radio', 'slider']);
for (const role of ['spinbutton', 'textbox', 'ColorWell']) CONTROLS.add(role);

// The controls on screen that a screen reader could only call by a sign, or not at
// all. Asks the browser itself, as it hands these names to screen readers.
async function namelessControls(page) {
  const asked = await page.context().newCDPSession(page);
  const { nodes } = await asked.send('Accessibility.getFullAXTree');
  const nameless = nodes.filter(
    (n) => !n.ignored && CONTROLS.has(n.role?.value) && !/\p{L}{2}|\d/u.test(n.name?.value || ''),
  );
  const describe = async (n) => {
    const { node } = await asked.send('DOM.describeNode', { backendNodeId: n.backendDOMNodeId });
    return `${n.role.value} "${n.name?.value || ''}" ${node.localName} ${node.attributes.join(' ')}`;
  };
  const found = await Promise.all(nameless.map(describe));
  await asked.detach();
  return found;
}

const openComfort = async ({ click }) => {
  await click('#project-btn');
  await click('.menu-item:has-text("Accessibility")');
};
const width = (page) => page.evaluate(() => innerWidth);

module.exports = [
  [
    'every control has a name for screen readers',
    async ({ page, click, clickAt, key }) => {
      const check = async (where) => assert.deepStrictEqual(await namelessControls(page), [], where);
      await key('Home');
      await click('#t-text');
      for (const panel of ['Shift+1', 'Shift+5', 'Shift+6', 'Shift+7', 'Shift+8', 'Shift+9']) {
        await key(panel);
        await check(`the panel of ${panel}`);
      }
      for (const tab of ['audio', 'transition', 'video']) {
        await key('Shift+7');
        await click(`.lib-tabs [data-tab="${tab}"]`);
        await check(`the ${tab} effects`);
      }
      await clickAt('#tl-lanes .tl-clip', undefined);
      await key('Shift+5');
      await check('a clip in Adjust');
      await key('g');
      await check('the Color space');
      await click('#gr-add');
      await click('.menu-item:has-text("Picked Color")');
      await check('a step in the Color space');
      await key('Escape');
      await key('Control+z');
      await key('g');
      await click('#layout-btn');
      await check('the Layout menu');
      await key('Escape');
      for (const [open, name] of [
        ['Control+m', 'Export'],
        ['?', 'the shortcuts'],
      ]) {
        await key(open);
        await check(name);
        await key('Escape');
      }
      await key('Control+z');
      await key('Escape');
    },
  ],
  [
    'make the text bigger and normal again',
    async (user) => {
      const { page, click, key } = user;
      const before = await width(page);
      await openComfort(user);
      await click('#cf-sizes button:has-text("Largest")');
      await page.waitForFunction((w) => Math.abs(innerWidth * 1.5 - w) < 3, before);
      assert.deepStrictEqual(await namelessControls(page), []);
      await page.locator('#cf-sizes button:has-text("Normal")').press('Enter');
      await page.waitForFunction((w) => innerWidth === w, before);
      await key('Escape');
    },
  ],
  [
    'calm the animations and let them move again',
    async (user) => {
      const { page, click } = user;
      const tile = page.locator('.lib-tile').first();
      const moves = async () => {
        await page.mouse.move(5, 5);
        const still = await tile.locator('canvas').evaluate((c) => c.toDataURL());
        await tile.hover();
        await page.waitForTimeout(500);
        return still !== (await tile.locator('canvas').evaluate((c) => c.toDataURL()));
      };
      const hintFades = () =>
        page.evaluate(() => getComputedStyle(document.getElementById('ps-frame')).transitionDuration);
      await user.key('Shift+7');
      await click('.lib-tabs [data-tab="transition"]');
      assert.strictEqual(await moves(), true);
      const setCalm = async () => {
        await openComfort(user);
        await click('#cf-calm');
        await click('#cf-done');
      };
      await setCalm();
      assert.strictEqual(await moves(), false);
      assert.strictEqual(await hintFades(), '0s');
      await setCalm();
      assert.strictEqual(await moves(), true);
      await click('.lib-tabs [data-tab="video"]');
    },
  ],
];
