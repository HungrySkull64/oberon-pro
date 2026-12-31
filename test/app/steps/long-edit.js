'use strict';
// An edit too long to have all its clips drawn: they come into sight when scrolling, and
// what is out of sight can still be picked.
const assert = require('node:assert');

const COUNT = 80;
const drawn = (page) => page.evaluate(() => [...document.querySelectorAll('.tl-clip')].map((el) => +el.dataset.id));
// Is every place in sight on V1 taken by a clip?
const isFilled = () => {
  const lane = document.querySelector('.tl-lane[data-track="V1"]').getBoundingClientRect();
  const view = document.getElementById('tl-scroll').getBoundingClientRect();
  return [0.1, 0.5, 0.9].every((part) => {
    const el = document.elementFromPoint(view.left + view.width * part, lane.top + lane.height / 2);
    return el?.closest('.tl-clip.video');
  });
};

async function drawnWhenScrolling({ page, answer, files, key, wait }) {
  await answer({ button: 1 }); // nothing to save
  await key('Control+Alt+n');
  await wait(() => window.__oberon.work.name === 'Untitled project' && !window.__oberon.work.busy);
  await page.evaluate((f) => window.__oberon.addMedia([f]), files[1]);
  await wait(() => window.__oberon.media.length === 1 && window.__oberon.media[0].peaks);
  await page.evaluate((count) => {
    const { addClip, media } = window.__oberon;
    for (let i = 0; i < count; i++) addClip(media[0], 'V1', i * 3, 0, 3);
    document.getElementById('tl-body').scrollTop = 0; // where the step before left it
  }, COUNT);
  const first = await drawn(page);
  assert.ok(first.length > 4 && first.length < COUNT, `${first.length} drawn`);
  assert.ok(await page.evaluate(isFilled));
  await page.evaluate(() => {
    document.getElementById('tl-scroll').scrollLeft = 9000;
  });
  await wait(isFilled);
  assert.ok(!(await drawn(page)).includes(first[0]), 'those far off are gone');
}

async function boxPicksWhatIsGone({ page, key, wait }) {
  const scrollTo = (x) =>
    page.evaluate((left) => {
      document.getElementById('tl-scroll').scrollLeft = left;
    }, x);
  await key('Escape');
  await scrollTo(0);
  const place = await page.evaluate(() => {
    const lane = document.querySelector('.tl-lane[data-track="V1"]').getBoundingClientRect();
    const view = document.getElementById('tl-scroll').getBoundingClientRect();
    return { x: view.left + 30, x2: view.right - 30, empty: lane.top - 6, y: lane.top + lane.height / 2 };
  });
  await page.mouse.move(place.x, place.empty);
  await page.mouse.down();
  await scrollTo(9000);
  await wait(isFilled);
  await page.mouse.move(place.x2, place.y, { steps: 3 });
  await page.mouse.up();
  const picked = await page.evaluate(() => {
    const { tl } = window.__oberon;
    const pictures = tl.clips.filter((c) => c.track === 'V1' && tl.selected.has(c.id));
    return pictures.map((c) => c.start / 3).sort((a, b) => a - b);
  });
  assert.strictEqual(picked[0], 0, 'from the first one on');
  assert.ok(picked.length > 36, `${picked.length} picked`);
  assert.deepStrictEqual(picked, [...picked.keys()], 'without a gap');
  await key('Escape');
  await scrollTo(0);
}

async function goBack({ click, wait }) {
  await click('#project-btn');
  await click('.menu-item:has-text("Start page")');
  await wait(() => !document.getElementById('start').hidden);
  await click('.st-project:has-text("Last film")');
  await wait(() => window.__oberon.work.name === 'Last film' && !window.__oberon.work.busy);
}

module.exports = [
  [
    'scroll through a long edit and pick its clips with a box, then go back to the project from before',
    async (user) => {
      await drawnWhenScrolling(user);
      await boxPicksWhatIsGone(user);
      await goBack(user);
    },
  ],
];
