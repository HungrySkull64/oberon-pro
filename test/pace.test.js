'use strict';
// Playing faster and backwards: the steps of the buttons and keys, sound that keeps
// its pitch, and a picture that can't keep up.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./window-script');

const RATE = 48000;
const { pace, setPace, endPace, nextSpeed, nextFast, atPace, keepUp } = load(
  ['playback/pace.js', 'sound/stretch.js'],
  ['pace', 'setPace', 'endPace', 'nextSpeed', 'nextFast', 'atPace', 'keepUp'],
  { AUDIO_RATE: RATE, performance },
);

const presses = (next, way, count) => {
  const speeds = [];
  for (let i = 0; i < count; i++) speeds.push(next(speeds.at(-1) ?? 0, way));
  return speeds;
};

test('the keys start at normal speed, the buttons at 1.5×, and both stay at 5×', () => {
  assert.deepStrictEqual(presses(nextSpeed, 1, 8), [1, 1.5, 2, 2.5, 3, 4, 5, 5]);
  assert.deepStrictEqual(presses(nextSpeed, -1, 8), [-1, -1.5, -2, -2.5, -3, -4, -5, -5]);
  assert.deepStrictEqual(presses(nextFast, 1, 7), [1.5, 2, 2.5, 3, 4, 5, 5]);
  assert.deepStrictEqual(presses(nextFast, -1, 7), [-1.5, -2, -2.5, -3, -4, -5, -5]);
});

test('turning round starts over', () => {
  assert.strictEqual(nextSpeed(2.5, -1), -1);
  assert.strictEqual(nextFast(-3, 1), 1.5);
});

// Three seconds of a tone, handed out as the engine does.
function tone(hz) {
  let at = 0;
  const end = 3 * RATE;
  return {
    readAudio(most) {
      const s = new Float32Array(2 * Math.min(most >> 1, end - at));
      for (let i = 0; i < s.length; i += 2, at++) s[i] = s[i + 1] = Math.sin((2 * Math.PI * hz * at) / RATE);
      return s;
    },
    ended: () => at >= end,
    stop: () => {},
  };
}

test('fast sound is shorter and keeps its pitch', () => {
  for (const speed of [1.5, 2, 2.5, 3, 4, 5]) {
    setPace(speed);
    const player = atPace(tone(220));
    const left = [];
    while (!player.ended()) {
      const s = player.readAudio(RATE / 4);
      for (let i = 0; i < s.length; i += 2) left.push(s[i]);
    }
    assert.ok(Math.abs(left.length / RATE - 3 / speed) < 0.06, `${speed}×: ${left.length / RATE} s`);
    const middle = left.slice(4800, 4800 + RATE / 2);
    const ups = middle.filter((x, i) => i && x >= 0 && middle[i - 1] < 0).length;
    assert.ok(Math.abs(ups - 110) <= 2, `${speed}×: ${2 * ups} Hz`);
  }
  endPace();
});

test('sound at any speed is the same however much of it is read at a time', () => {
  for (const speed of [0.3, 0.5, 0.8, 1.7, 4]) {
    setPace(speed);
    const read = (most) => {
      const player = atPace(tone(331));
      const parts = [];
      while (!player.ended()) parts.push(...player.readAudio(most));
      return parts;
    };
    assert.deepStrictEqual(read(RATE / 2), read(1), `${speed}×`);
  }
  endPace();
});

test('a picture that trails skips ahead, but not at an easy speed', () => {
  const started = [];
  const v = { player: { frameReady: () => false, start: (t, back) => started.push(t, back) } };
  const play = (rate) => [0, 300, 500, 700].forEach((now) => keepUp(v, 10 + now / 1000, rate, now));
  play(1);
  assert.deepStrictEqual(started, []);
  play(3);
  assert.ok(started[0] > 11 && started[0] < 12);
  v.behind = null;
  play(-1);
  assert.ok(started[2] > 10 && started[2] < 10.5, 'backwards: to an earlier place');
  assert.deepStrictEqual([started.length, started[1], started[3]], [4, false, true]);
  setPace(3);
  endPace();
  assert.strictEqual(pace.speed, 1);
});
