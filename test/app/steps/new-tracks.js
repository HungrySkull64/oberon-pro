'use strict';
// Dragging a clip past the last track, the tracks scrolling along, and putting the video
// tracks out of sight to edit sound.
const assert = require('node:assert');

const trackIds = (page) => page.evaluate(() => window.__oberon.TRACKS.map((t) => t.id));
const clipTrack = (page, id) => page.evaluate((n) => window.__oberon.tl.clips.find((c) => c.id === n).track, id);
const box = (page, selector) => page.locator(selector).boundingBox();
const settled = (page) =>
  page.evaluate(
    () =>
      new Promise((r) => {
        requestAnimationFrame(() => requestAnimationFrame(r));
      }),
  );
// No room is left between the last track and the scrollbar.
const emptyStrip = (page) =>
  page.evaluate(() => {
    const [body, scroll] = ['tl-body', 'tl-scroll'].map((id) => document.getElementById(id));
    const last = document.getElementById('tl-lanes').lastElementChild.getBoundingClientRect();
    const scrollbar = scroll.offsetHeight - scroll.clientHeight;
    return body.getBoundingClientRect().bottom - scrollbar - last.bottom;
  });

// Takes hold of a clip in the middle, wherever it is.
async function grab(page, id) {
  await page.locator(`.tl-clip[data-id="${id}"]`).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const at = await box(page, `.tl-clip[data-id="${id}"]`);
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  return at.x + at.width / 2;
}

let clips = null; // { sound, picture }: ids

module.exports = [
  [
    'drag a sound below the last track: a new one is there',
    async ({ page, key, wait }) => {
      await key('Control+n');
      clips = await page.evaluate(() => {
        const { addClip, media } = window.__oberon;
        const sound = addClip(
          media.find((m) => m.name === 'song.wav'),
          'A1',
          0,
        );
        const picture = addClip(
          media.find((m) => m.name === 'photo.png'),
          'V1',
          1,
        );
        return { sound: sound.id, picture: picture.id };
      });
      await key('Escape');
      const before = await trackIds(page);
      const x = await grab(page, clips.sound);
      const body = await box(page, '#tl-body');
      const below = body.y + body.height + 12;
      await page.mouse.move(x, below - 30, { steps: 3 });
      await page.mouse.move(x, below, { steps: 3 });
      await wait(() => window.__oberon.TRACKS.at(-1).id === 'A4');
      await page.mouse.up();
      assert.deepStrictEqual(await trackIds(page), [...before, 'A4'], 'only one');
      assert.strictEqual(await clipTrack(page, clips.sound), 'A4');
      const lane = await box(page, '.tl-lane[data-track="A4"]');
      assert.ok(lane.y + lane.height <= body.y + body.height, 'and it is in sight');
      await key('Control+z');
      assert.deepStrictEqual(await trackIds(page), before, 'undo takes the track back too');
      assert.strictEqual(await clipTrack(page, clips.sound), 'A1');
    },
  ],
  [
    'drag it there and back: no track is left over',
    async ({ page, wait, placeOn }) => {
      const before = await trackIds(page);
      const x = await grab(page, clips.sound);
      const body = await box(page, '#tl-body');
      await page.mouse.move(x, body.y + body.height + 12, { steps: 6 });
      await wait(() => window.__oberon.TRACKS.at(-1).id === 'A4');
      await page.mouse.move(x, (await placeOn(['A2', 0])).y, { steps: 6 });
      await page.mouse.up();
      assert.deepStrictEqual(await trackIds(page), before);
      assert.strictEqual(await clipTrack(page, clips.sound), 'A2');
    },
  ],
  [
    'drag a picture above the top track, with the tracks scrolling along',
    async ({ page, wait }) => {
      const x = await grab(page, clips.picture);
      await page.evaluate(() => {
        const body = document.getElementById('tl-body');
        body.scrollTop = body.scrollHeight;
      });
      const body = await box(page, '#tl-body');
      await page.mouse.move(x, body.y - 6, { steps: 6 });
      await wait(() => document.getElementById('tl-body').scrollTop === 0);
      await page.mouse.move(x, body.y - 8);
      await wait(() => window.__oberon.TRACKS[0].id === 'V4');
      await page.mouse.up();
      assert.strictEqual(await clipTrack(page, clips.picture), 'V4');
    },
  ],
  [
    'drop a sound from the bin at the very end: a new track too',
    async ({ page, key }) => {
      await page.evaluate(() => {
        const body = document.getElementById('tl-body');
        body.scrollTop = body.scrollHeight;
      });
      const lane = await box(page, '.tl-lane[data-track="A3"]');
      await page.evaluate(
        ([y, left]) => {
          const { media, dropMedia } = window.__oberon;
          dropMedia(
            media.find((m) => m.name === 'song.wav'),
            left,
            y,
          );
        },
        [lane.y + lane.height - 3, lane.x + 5],
      );
      assert.strictEqual((await trackIds(page)).at(-1), 'A4');
      await key('Control+z');
      assert.strictEqual((await trackIds(page)).at(-1), 'A3');
    },
  ],
  [
    'put the video tracks away and bring them back',
    async ({ page, click }) => {
      const heads = () => page.locator('.tl-head').count();
      const all = (await trackIds(page)).length;
      assert.strictEqual(await heads(), all);
      const heights = await page.evaluate(() => {
        const sound = window.__oberon.TRACKS.filter((t) => t.kind === 'audio');
        return sound.map((t) => [t.h, (t.h = 40)][0]);
      });
      await click('#t-video-away');
      await settled(page);
      await page.evaluate((was) => {
        const sound = window.__oberon.TRACKS.filter((t) => t.kind === 'audio');
        sound.forEach((t, i) => (t.h = was[i]));
      }, heights);
      assert.strictEqual(await heads(), 3, 'only the sound tracks');
      assert.ok(Math.abs(await emptyStrip(page)) < 2, `${await emptyStrip(page)} px are left empty`);
      await click('#t-video-away');
      assert.strictEqual(await heads(), all);
      // The same with the wheel, over the track names.
      const head = await box(page, '#tl-heads');
      await page.mouse.move(head.x + 20, head.y + 60);
      for (let i = 0; i < 6 && (await heads()) === all; i++) {
        await page.mouse.wheel(0, 200);
        await page.waitForTimeout(400);
      }
      assert.strictEqual(await heads(), 3);
      await page.mouse.wheel(0, -200);
      await page.waitForTimeout(400);
      assert.strictEqual(await heads(), all);
    },
  ],
];
