'use strict';
// Touch up on a podcast: two microphones on two tracks, the second started half a second
// late. The sound is bursts, so the words are given.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ffmpegPath } = require('../../../src/main/ffmpeg');

// Who talks from when to when, of 24 seconds. Each hears the other softly too.
const ANN = '(between(t,2,6)+between(t,14,20))';
const BEN = 'between(t,7,10)';
const LATE = 0.5;

function makeMicrophone(file, own, other, from) {
  const syllables = 'gt(sin(9*t)+sin(13.7*t)+sin(5.3*t),0)';
  const sound = `aevalsrc='(0.3*${own}+0.03*${other})*${syllables}*sin(1400*t)':s=48000:d=24`;
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', sound, '-ss', String(from), file]);
}

const pieces = (page, track) =>
  page.evaluate(
    (on) =>
      window.__oberon.tl.clips
        .filter((c) => c.track === on)
        .sort((a, b) => a.start - b.start)
        .map((c) => ({ start: c.start, in: c.in, out: c.out, effects: c.effects.map((e) => e.type).sort() })),
    track,
  );

module.exports = [
  [
    'stack two microphones in a new sequence',
    async ({ page, dir, key, wait }) => {
      const files = ['ann.wav', 'ben.wav'].map((name) => path.join(dir, name));
      makeMicrophone(files[0], ANN, BEN, 0);
      makeMicrophone(files[1], BEN, ANN, LATE);
      await key('Control+n');
      await page.evaluate((list) => window.__oberon.addMedia(list), files);
      await wait(() => window.__oberon.media.every((m) => m.info && (!m.info.audio || m.peaks)));
      await page.evaluate((list) => {
        const { addClip, media, wordsKnown } = window.__oberon;
        const said = [
          [2, 3, 4, 5, 14.5, 15.5, 17, 19],
          [6.5, 7.5, 8.5],
        ].map((times, i) => times.map((from, n) => ({ text: `word${i}${n}`, from, to: from + 0.5 })));
        list.forEach((file, i) => {
          wordsKnown.set(file, said[i]);
          addClip(
            media.find((m) => m.path === file),
            ['A1', 'A2'][i],
            0,
          );
        });
      }, files);
      await key('\\');
      assert.strictEqual((await pieces(page, 'A2')).length, 1);
    },
  ],
  [
    'touch up both microphones together',
    async ({ page, click, choose, wait }) => {
      await click('.tl-clip:has-text("ann.wav")');
      await click('.tl-clip:has-text("ben.wav")', { modifiers: ['Shift'] });
      await click('#t-touchup');
      await wait(() => !document.getElementById('tu-go').disabled && document.getElementById('tu-listening').hidden);
      assert.strictEqual(await page.textContent('#tu-title'), 'Touch up this podcast');
      assert.match(await page.textContent('#tu-layers'), /ben\.wav.*0\.50 s out of step/);
      await choose('#tu-silent', 'down');
      await click('#tu-go');
      const [ann, ben] = [await pieces(page, 'A1'), await pieces(page, 'A2')];
      assert.strictEqual(ann.length, 2, 'the pause between them is cut out');
      const starts = (list) => list.map((c) => c.start);
      assert.deepStrictEqual(starts(ann), starts(ben), 'both are cut at the same time');
      ann.forEach((c, i) => assert.ok(Math.abs(c.in - ben[i].in - LATE) < 0.03, 'and they are in step'));
      for (const c of [...ann, ...ben]) assert.deepStrictEqual(c.effects, ['rescue', 'volume']);
    },
  ],
  [
    'undo it all at once',
    async ({ page, key }) => {
      await key('Control+z');
      for (const track of ['A1', 'A2']) {
        const [only, ...more] = await pieces(page, track);
        assert.deepStrictEqual([only.start, only.in, only.effects.length, more.length], [0, 0, 0, 0]);
      }
    },
  ],
  [
    'clear the dead air of both, and undo that',
    async ({ page, click, choose, key, wait }) => {
      await click('.tl-clip:has-text("ann.wav")');
      await click('.tl-clip:has-text("ben.wav")', { modifiers: ['Shift'] });
      await click('#t-touchup');
      await wait(() => !document.getElementById('tu-go').disabled && document.getElementById('tu-listening').hidden);
      await choose('#tu-silent', 'out');
      await click('#tu-go');
      const [ann, ben] = [await pieces(page, 'A1'), await pieces(page, 'A2')];
      assert.deepStrictEqual([ann.length, ben.length], [2, 1], 'only where they talk');
      const end = (c) => c.start + c.out - c.in;
      assert.ok(ben[0].start > end(ann[0]) - 0.3 && end(ben[0]) < ann[1].start + 0.3, 'Ben is between what Ann says');
      await key('Control+z');
      assert.strictEqual((await pieces(page, 'A2'))[0].out, (await pieces(page, 'A2')).at(-1).out);
    },
  ],
];
