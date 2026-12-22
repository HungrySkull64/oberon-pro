'use strict';
// The Sound panel: picking out part of a sound and editing it, and blending two
// songs. The songs are made here: a click on every beat, louder on each bar.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RATE = 24000;

// A mono 16-bit WAV of clicks at a tempo.
function writeClicks(file, bpm, seconds) {
  const samples = new Int16Array(RATE * seconds);
  const beat = (60 / bpm) * RATE;
  for (let i = 0; i < samples.length; i++) {
    const n = Math.floor(i / beat);
    const since = i - n * beat;
    const loud = n % 4 ? 0.4 : 0.9;
    samples[i] = 32000 * loud * Math.exp(-since / 500) * Math.sin((2 * Math.PI * 90 * since) / RATE);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + samples.byteLength, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(samples.byteLength, 40);
  fs.writeFileSync(file, Buffer.concat([head, Buffer.from(samples.buffer)]));
}

// The place in the Sound panel for a time on the timeline.
const placeInSound = (page, t) =>
  page.evaluate((at) => {
    const r = document.getElementById('snd-view').getBoundingClientRect();
    return { x: r.left + window.__wavecut.roomX(at), y: r.top + r.height * 0.7 };
  }, t);

async function pickPart(page, from, to) {
  const [a, b] = [await placeInSound(page, from), await placeInSound(page, to)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, a.y, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

const clipsOf = (page, name) =>
  page.evaluate(
    (n) =>
      window.__wavecut.tl.clips
        .filter((c) => c.m.name === n)
        .map((c) => ({
          id: c.id,
          start: c.start,
          end: c.start + c.out - c.in,
          tin: c.tin,
          kind: c.tinKind,
          mix: c.tinMix,
        })),
    name,
  );

module.exports = [
  [
    'open a song in the Sound panel',
    async ({ page, dir, wait }) => {
      const files = [
        ['slow.wav', 100],
        ['fast.wav', 120],
      ].map(([name, bpm]) => {
        writeClicks(path.join(dir, name), bpm, 24);
        return path.join(dir, name);
      });
      await page.evaluate((f) => window.__wavecut.addMedia(f), files);
      await wait(() => window.__wavecut.media.every((m) => m.info && (!m.info.audio || m.peaks)));
      await page.evaluate(() => {
        const { media, tl, addClip, openSoundPanel } = window.__wavecut;
        const [slow, fast] = ['slow.wav', 'fast.wav'].map((n) => media.find((m) => m.name === n));
        const end = Math.ceil(Math.max(...tl.clips.map((c) => c.start + c.out - c.in)));
        const first = addClip(slow, 'A1', end);
        addClip(fast, 'A1', end + 24);
        openSoundPanel(first);
      });
      await wait(() => window.__wavecut.media.filter((m) => /slow|fast/.test(m.name)).every((m) => m.beat));
      const found = await page.evaluate(() =>
        window.__wavecut.media.filter((m) => /slow|fast/.test(m.name)).map((m) => Math.round(m.beat.bpm)),
      );
      assert.deepStrictEqual(found, [100, 120], 'both tempos are found');
    },
  ],
  [
    'cut a part out of it',
    async ({ page, key }) => {
      const [{ start }] = await clipsOf(page, 'slow.wav');
      await pickPart(page, start + 4, start + 7);
      await key('Delete');
      const after = await clipsOf(page, 'slow.wav');
      assert.strictEqual(after.length, 2);
      assert.ok(Math.abs(after[1].start - after[0].end) < 1e-6, 'the gap is closed');
    },
  ],
  [
    'silence a part, then undo it',
    async ({ page, click, key }) => {
      const [{ start }] = await clipsOf(page, 'slow.wav');
      await pickPart(page, start + 1, start + 2);
      await click('#snd-silence');
      const quiet = await page.evaluate(() =>
        window.__wavecut.tl.clips.some((c) => c.effects[0]?.keys?.level?.some((k) => k.v === -60)),
      );
      assert.ok(quiet, 'the volume line goes down');
      await key('Escape');
      await key('Control+z');
    },
  ],
  [
    'fade a song in',
    async ({ page, click }) => {
      const at = await placeInSound(page, (await clipsOf(page, 'slow.wav'))[0].start + 1);
      await page.mouse.click(at.x, at.y);
      await click('#snd-fade-in');
    },
  ],
  [
    'blend two songs in step, then undo it',
    async ({ page, wait, click, key }) => {
      const [, last] = await clipsOf(page, 'slow.wav');
      const at = await placeInSound(page, last.start + 1);
      await page.mouse.click(at.x, at.y);
      await click('#snd-blend');
      await wait(() => window.__wavecut.tl.clips.some((c) => c.tinKind === 'beat'));
      const [fast] = await clipsOf(page, 'fast.wav');
      assert.ok(fast.tin > 4 && fast.start < last.end, 'they overlap');
      assert.strictEqual(fast.mix, 'filter', 'mixed the way that suits these tempos');
      // Playing goes straight through it.
      await key('Space');
      await wait((t) => window.__wavecut.tl.playhead > t, fast.start - fast.tin / 2 + 0.5);
      // The meter beside the timeline shows it, and says how loud it is.
      await wait(() => document.getElementById('meter').dataset.word);
      const peak = await page.evaluate(() =>
        parseFloat(document.querySelector('#meter-bars > div').style.getPropertyValue('--line-at')),
      );
      assert.ok(peak > 40, `the peak line is ${peak}% up`);
      await key('Space');
      await key('Control+z');
      await key('Home'); // where it stopped depends on the computer's speed
    },
  ],
  [
    'mix two songs with a transition from the Effects panel, then undo it',
    async ({ page, wait, click, key }) => {
      await click('.lib-tabs button:has-text("Transitions")');
      const [fast] = await clipsOf(page, 'fast.wav');
      await page.locator('.lib-tile', { hasText: 'Echo Out' }).dragTo(page.locator(`.tl-clip[data-id="${fast.id}"]`), {
        targetPosition: { x: 4, y: 12 },
      });
      await wait(() => window.__wavecut.tl.clips.some((c) => c.tinMix === 'echo'));
      await click('.lib-tabs button:has-text("Video")');
      await key('Control+z');
      await key('Home');
      await page.evaluate(() => window.__wavecut.showPanel('viewer'));
    },
  ],
];
