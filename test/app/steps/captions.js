'use strict';
// Captions, on the clip Touch up's steps made. It has no speech, so the words are
// given; hearing them for real is part of the Touch up steps.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const WORDS = 'So here is the plan. We start small, and then we grow it.'.split(' ');

const captions = (page) =>
  page.evaluate(() =>
    window.__oberon.tl.clips
      .filter((c) => c.caption)
      .sort((a, b) => a.start - b.start)
      .map((c) => c.effects[0].params.words),
  );
const box = (n) => `.cap-words >> nth=${n}`;

// An .srt file of captions of two seconds each, the first one at `from`.
function captionFile(from, texts) {
  const time = (s) => new Date(s * 1000).toISOString().slice(11, 23).replace('.', ',');
  const cue = (text, i) => `${i + 1}\r\n${time(from + 2 * i)} --> ${time(from + 2 * i + 2)}\r\n${text}\r\n\r\n`;
  return texts.map(cue).join('');
}

module.exports = [
  [
    'make captions of what is said',
    async ({ page, click, key, wait }) => {
      await page.evaluate((words) => {
        const { addClip, media, tl, wordsKnown } = window.__oberon;
        const talk = media.find((m) => m.name === 'talk.mp4');
        const said = words.map((text, i) => ({ text, from: 1 + i * 0.4, to: 1.3 + i * 0.4 }));
        wordsKnown.set(talk.path, said);
        addClip(talk, null, Math.max(...tl.clips.map((c) => c.start + c.out - c.in)));
      }, WORDS);
      await key('Shift+Digit9');
      await click('#cap-make');
      await wait(() => window.__oberon.tl.clips.some((c) => c.caption));
      assert.strictEqual((await captions(page)).join(' '), WORDS.join(' '));
    },
  ],
  [
    'correct, divide and join captions',
    async ({ page, click, key }) => {
      const before = await captions(page);
      await click(box(1));
      await key('End');
      await page.keyboard.type(' folks');
      for (let i = 0; i < 6; i++) await key('ArrowLeft');
      await key('Enter');
      const divided = await captions(page);
      assert.deepStrictEqual(divided.slice(1, 3), [before[1], 'folks']);
      await key('Backspace');
      await key('Escape');
      assert.strictEqual((await captions(page))[1], `${before[1]} folks`);
    },
  ],
  [
    'captions on a locked track keep their look',
    async ({ page, choose, click }) => {
      const looks = () => page.evaluate(() => window.__oberon.tl.clips.filter((c) => c.caption).map((c) => c.effects));
      const track = await page.evaluate(() => window.__oberon.tl.clips.find((c) => c.caption).track);
      const lock = `.tl-head[data-head="${track}"] .tl-switch[data-field="lock"]`;
      const before = await looks();
      await page.locator(lock).scrollIntoViewIfNeeded();
      await click(lock);
      await choose('#cap-look', 'Word in a box');
      assert.deepStrictEqual(await looks(), before);
      await click(lock);
    },
  ],
  [
    'show two lines at once, in another look',
    async ({ page, choose }) => {
      const words = (await captions(page)).join(' ');
      await choose('#cap-length', 'two');
      await choose('#cap-look', 'Word in a box');
      const now = await captions(page);
      assert.strictEqual(now.join(' '), words, 'the correction is still there');
      assert.strictEqual(now.length, 2, 'one for each sentence');
    },
  ],
  [
    'each word pops as it is said',
    async ({ page, choose }) => {
      await choose('#cap-look', 'Word pops');
      const moves = await page.evaluate(() =>
        window.__oberon.tl.clips.filter((c) => c.caption).map((c) => c.effects[0].params.sayMove),
      );
      assert.deepStrictEqual(moves, ['pop', 'pop']);
    },
  ],
  [
    'open an .srt file, and take it back',
    async ({ page, dir, click, key, wait }) => {
      const before = await captions(page);
      const file = path.join(dir, 'from elsewhere.srt');
      const at = await page.evaluate(() =>
        Math.min(...window.__oberon.tl.clips.filter((c) => c.caption).map((c) => c.start)),
      );
      fs.writeFileSync(file, captionFile(at, ['<i>Hello</i>\r\nthere.', 'How are you today?', 'Good.']));
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('#cap-open')]);
      await chooser.setFiles(file);
      await wait(() => window.__oberon.tl.clips.filter((c) => c.caption).length === 3);
      assert.deepStrictEqual(await captions(page), ['Hello there.', 'How are you today?', 'Good.']);
      assert.strictEqual(await page.locator('#cap-length').inputValue(), 'line', 'as long as they are in the file');
      await key('Control+z');
      assert.deepStrictEqual(await captions(page), before);
    },
  ],
];
