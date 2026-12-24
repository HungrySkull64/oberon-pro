'use strict';
// What someone new sees: the start page, then the tour, once. Starts the real app twice,
// as the same user.
const assert = require('node:assert');
const { openApp } = require('./harness');
const { namelessControls } = require('./steps/names');

const pageOpen = (page) => page.waitForSelector('#start[data-stage="open"]');
const isVisible = (page, id) => page.locator(id).isVisible();

// Goes through the whole tour, and checks that it points at something in the window
// without covering it.
async function takeTour(page) {
  await page.click('#tour-next');
  const count = await page.evaluate(() => document.getElementById('tour-count').textContent);
  const stops = Number(count.split(' of ')[1]);
  for (let n = 1; n <= stops; n++) {
    assert.match(await page.textContent('#tour-count'), new RegExp(`^${n} of`));
    await page.waitForTimeout(350); // the light moves there
    const [light, card] = await Promise.all(['#tour-light', '#tour-card'].map((x) => page.locator(x).boundingBox()));
    const room = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    const title = await page.textContent('#tour-title');
    for (const b of [light, card]) {
      assert.ok(b.width > 10 && b.height > 10, `${title}: there is something to see`);
      assert.ok(b.x > -1 && b.y > -1 && b.x + b.width < room.w + 1 && b.y + b.height < room.h + 1, title);
    }
    const apart =
      card.x >= light.x + light.width ||
      light.x >= card.x + card.width ||
      card.y >= light.y + light.height ||
      light.y >= card.y + card.height;
    assert.ok(apart, `${title}: the card leaves it in sight`);
    assert.deepStrictEqual(await namelessControls(page), [], title);
    await page.keyboard.press('Enter');
  }
  assert.ok(!(await isVisible(page, '#tour')), 'the last button ends it');
}

module.exports = async function checkFirstTime() {
  const first = await openApp({ startPage: true });
  let last = first;
  try {
    const { page } = first;
    await pageOpen(page);
    assert.ok(await isVisible(page, '#st-none'), 'no projects yet, and it says so');
    assert.ok(!(await isVisible(page, '#st-back')), 'there is no edit to go back to');
    await page.click('#st-record');
    await page.waitForSelector('#recorder[data-stage="off"]');
    assert.strictEqual(await page.evaluate(() => window.streams.length), 0, 'no camera or microphone is on');
    assert.ok(!(await isVisible(page, '#tour')), 'one thing at a time');
    await page.click('#rec-cancel');
    await page.waitForSelector('#tour.asking');
    await takeTour(page);
    assert.deepStrictEqual(first.errors, []);
    await first.kill();
    last = await openApp({ again: first, startPage: true });
    await pageOpen(last.page);
    await last.page.click('#st-new');
    await last.page.waitForSelector('#start', { state: 'hidden' });
    await last.page.waitForTimeout(300);
    assert.ok(!(await isVisible(last.page, '#tour')), 'the second time there is no tour');
    console.log('✓ someone new is welcomed, and offered the tour once');
  } finally {
    await last.close();
  }
};
