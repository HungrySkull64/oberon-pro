'use strict';
// Clips that play backwards, alone and with a speed of their own (src/app/mixer/clip-pages.js and
// engine/core/src/mix/back.rs).
const test = require('node:test');
const assert = require('node:assert');
const { RATE, soundOf, openWindow, hear } = require('./edit-sound');

const SECONDS = 8;
// Sound that says where in the media it is, in tenths. The second one stops before its end.
const place = (n) => n / RATE / 10;
const song = soundOf(SECONDS, place);
const short = { ...soundOf(6, place), info: { audio: {}, duration: SECONDS } };

function open(m, more) {
  const w = openWindow();
  const c = { id: 1, m, track: 'A1', start: 0, in: 0, out: SECONDS, effects: [], tin: 0, tout: 0, back: true };
  w.tl.clips = [Object.assign(c, more)];
  return w;
}
const left = (s) => Array.from({ length: s.length / 2 }, (_, i) => 10 * s[2 * i]);

test('every sample comes, last first, across the parts it is read in', async () => {
  const w = open(song, { in: 0.5, out: 7.5 });
  const s = left(await hear(w.mixedEdit(0), 7));
  // The cuts themselves are softened.
  for (let i = 200; i < s.length - 200; i++) assert.ok(Math.abs(s[i] - (7.5 - (i + 1) / RATE)) < 1e-4, `${i}: ${s[i]}`);
});

test('where the media has no sound any more it is silent', async () => {
  const s = left(await hear(open(short).mixedEdit(0), 4));
  assert.deepStrictEqual([s[0], s[RATE]], [0, 0]);
  assert.ok(Math.abs(s[3 * RATE] - 5) < 1e-3);
});

test('a clip that plays backwards is heard at the right moments, also after going back', async () => {
  const ramp = [
    { t: 2, v: 0.5 },
    { t: 5, v: 3 },
  ];
  for (const more of [{}, { speed: 2 }, { ramp }]) {
    const w = open(song, { start: 1, in: 1, out: 7, ...more });
    const sound = w.mixedEdit(1.2, { back: 1 });
    const first = left(await hear(sound, 1));
    const back = sound.mark();
    const heard = left(await hear(sound, 0.4));
    back();
    assert.deepStrictEqual(left(await hear(sound, 0.4)), heard);
    assert.ok(first[0] < 7 && first[RATE - 1] < first[0] - 0.3, `${first[0]} to ${first[RATE - 1]}`);
    if (!more.speed && !more.ramp) assert.ok(Math.abs(first[RATE - 1] - 5.8) < 0.001);
    if (more.speed) assert.ok(Math.abs(first[RATE - 1] - 4.6) < 0.08, `${first[RATE - 1]}`);
  }
});
