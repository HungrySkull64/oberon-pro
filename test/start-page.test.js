'use strict';
// What the start page says about earlier projects, and where the tour goes.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { load, plain } = require('./window-script');

const { recentWords } = load('start-page/recent.js', ['recentWords']);
const { TOUR_STOPS, TOUR_GAP, boxAround, besideBox } = load(
  ['tour/stops.js', 'tour/place.js'],
  ['TOUR_STOPS', 'TOUR_GAP', 'boxAround', 'besideBox'],
);

test('a project says when it was saved, by the days on the calendar, and where it is', () => {
  const now = new Date(2026, 11, 24, 0, 30).getTime();
  const saved = (...when) => recentWords({ saved: new Date(...when).getTime(), folder: 'Films' }, now);
  assert.strictEqual(saved(2026, 11, 24, 0, 10), 'Saved today in Films');
  assert.strictEqual(saved(2026, 11, 23, 23, 50), 'Saved yesterday in Films');
  assert.strictEqual(saved(2026, 11, 18, 12), 'Saved 6 days ago in Films');
  assert.match(saved(2025, 2, 5), /^Saved on .*2025.* in Films$/);
  assert.strictEqual(saved(2026, 11, 25), 'Saved today in Films', 'a clock that was set back');
  assert.strictEqual(recentWords({ saved: now, folder: '' }, now), 'Saved today');
});

test('the card is beside what it is about, in the window, and covers it only when it must', () => {
  const room = { w: 1000, h: 800 };
  const card = { w: 300, h: 200 };
  const about = (left, top, right, bottom) => plain(besideBox({ left, top, right, bottom }, card, room));
  assert.deepStrictEqual(about(0, 0, 200, 400), { left: 200 + TOUR_GAP, top: 100 });
  assert.deepStrictEqual(about(400, 0, 1000, 400), { left: 400 - TOUR_GAP - 300, top: 100 });
  assert.deepStrictEqual(about(100, 0, 900, 40), { left: 350, top: 40 + TOUR_GAP });
  assert.deepStrictEqual(about(100, 500, 1000, 800), { left: 400, top: 500 - TOUR_GAP - 200 });
  assert.deepStrictEqual(about(0, 0, 1000, 800), { left: 350, top: 300 });
  assert.deepStrictEqual(about(0, 780, 50, 800), { left: 50 + TOUR_GAP, top: 800 - 200 - TOUR_GAP });
});

test('several parts make one box', () => {
  const parts = [
    { left: 5, top: 9, right: 20, bottom: 30 },
    { left: 20, top: 2, right: 40, bottom: 25 },
  ];
  assert.deepStrictEqual(plain(boxAround(parts)), { left: 5, top: 2, right: 40, bottom: 30 });
});

test('the tour is short, and what it points at is on the page', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  assert.ok(TOUR_STOPS.length <= 8);
  for (const { title, text, ids = [], panels = [] } of TOUR_STOPS) {
    assert.ok(text.length < 170, `${title} is brief`);
    assert.ok(ids.length + panels.length > 0);
    for (const id of ids) assert.ok(page.includes(`id="${id}"`), id);
  }
});
