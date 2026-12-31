'use strict';
// Touch up by words, on the two microphones that podcast.js left on the timeline.
const assert = require('node:assert');

const word = (text) => `.tu-word:text-is("${text}")`;
const cutsIn = (page, track) =>
  page.evaluate(
    (on) =>
      window.__oberon.tl.clips
        .filter((c) => c.track === on)
        .sort((a, b) => a.start - b.start)
        .map((c) => [c.in, c.out]),
    track,
  );
const gone = async (page) => (await page.locator('.tu-word.gone').allTextContents()).map((t) => t.trim());
const heard = () => !document.getElementById('tu-go').disabled && document.getElementById('tu-listening').hidden;

module.exports = [
  [
    'take words out of a talk, and put some back',
    async ({ page, click, doubleClick, drag, key, wait }) => {
      await key('Control+Shift+a');
      await click('.tl-clip:has-text("ann.wav")');
      await click('#t-touchup');
      await wait(heard);
      await click('#tu-see-said');
      assert.deepStrictEqual(await gone(page), []);
      await drag(word('word01'), word('word03'));
      await key('Delete');
      assert.deepStrictEqual(await gone(page), ['word01', 'word02', 'word03']);
      await click(word('word02'));
      assert.strictEqual(await page.textContent('#tu-take'), 'Put back');
      await click('#tu-take');
      assert.deepStrictEqual(await gone(page), ['word01', 'word03']);
      await key('Control+z');
      assert.deepStrictEqual(await gone(page), ['word01', 'word02', 'word03']);
      await doubleClick(word('word05')); // no full stops here, so it is all one sentence
      assert.strictEqual(await page.locator('.tu-word[aria-selected=true]').count(), 8);
      await click(word('word06'));
      await key('Shift+ArrowRight');
      await key('Backspace');
      await click('#tu-see-found');
      assert.match(await page.textContent('#tu-list'), /Taken out: “word06 word07”/);
      await click('.tu-cut:has-text("word06 word07") input');
      await click('#tu-see-said');
      assert.deepStrictEqual(await gone(page), ['word01', 'word02', 'word03'], 'unticking puts them back');
      await click('#tu-go');
      await wait(() => document.getElementById('touchup').hidden);
      const kept = await cutsIn(page, 'A1');
      for (const [at, there] of [
        ...[2.2, 14.7, 15.7, 17.2, 19.2].map((t) => [t, true]),
        ...[3.2, 4.2, 5.2].map((t) => [t, false]),
      ])
        assert.strictEqual(
          kept.some(([a, b]) => at > a && at < b),
          there,
          `the sound at ${at}`,
        );
    },
  ],
  [
    'undo it, and take out what one of two people says',
    async ({ page, click, choose, key, wait }) => {
      await key('Control+z');
      await click('.tl-clip:has-text("ann.wav")');
      await click('.tl-clip:has-text("ben.wav")', { modifiers: ['Shift'] });
      await click('#t-touchup');
      await wait(heard);
      await click('#tu-see-said');
      assert.deepStrictEqual(await page.locator('.tu-paragraph b').allTextContents(), ['A1 ', 'A2 ', 'A1 ', 'A1 ']);
      await click(word('word11'));
      await click('#tu-take');
      assert.deepStrictEqual(await gone(page), ['word11']);
      await choose('#tu-silent', 'down');
      await click('#tu-go');
      await wait(() => document.getElementById('touchup').hidden);
      const [ann, ben] = [await cutsIn(page, 'A1'), await cutsIn(page, 'A2')];
      assert.strictEqual(ann.length, 3, 'one more cut than without it');
      assert.strictEqual(ben.length, 3, 'through both');
      await key('Control+z');
      await key('Home');
    },
  ],
];
