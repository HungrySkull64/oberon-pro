'use strict';
// What a loudness meter shows as sound goes by: a bar that jumps up and falls
// back slowly, a line that rests at the last peak, a red light that stays on once it
// was too loud, and one plain word for it all.
// No page elements here (test/levels.test.js); meter.js draws it.

const METER_FLOOR = -54; // dB at the bottom of a meter
const METER_MARKS = [0, -6, -12, -24, -36, -48];
const METER_FALL = 24; // dB a second a bar falls back by
const PEAK_REST = 1.5; // seconds the line stays at a peak before it falls too
const WORD_REST = 3; // seconds of sound the word sums up
const QUIET_BELOW = -20; // dB: nothing louder than this lately is hard to hear
const TOO_LOUD = 0.1; // dB: past full, where the speakers and exported files crackle

const levelDb = (peak) => Math.max(METER_FLOOR, 20 * Math.log10(peak + 1e-9));
// How far up a meter a loudness is (0..1).
const meterHeight = (db) => Math.max(0, Math.min(1, 1 - db / METER_FLOOR));

const newLevel = () => ({ bar: METER_FLOOR, line: METER_FLOOR, rested: 0, over: false });

// Moves one side's bar and line on by `seconds`, to a loudness of `db` now. Its light goes
// on by itself, but not off: a moment too short to see must not be missed.
function moveLevel(level, db, seconds) {
  level.bar = Math.max(db, level.bar - METER_FALL * seconds, METER_FLOOR);
  level.rested += seconds;
  if (db > TOO_LOUD) level.over = true;
  if (db >= level.line) Object.assign(level, { line: db, rested: 0 });
  else if (level.rested > PEAK_REST) level.line = Math.max(level.bar, level.line - METER_FALL * seconds);
}

const newWord = () => ({ word: '', most: -Infinity, age: 0 });

// The word under the meter: 'Too loud' shows at once and stays long enough to be
// read; the others follow the loudest moment of the last few seconds.
function moveWord(w, db, seconds, playing) {
  w.age += seconds;
  if (db > TOO_LOUD) Object.assign(w, { word: 'Too loud', most: -Infinity, age: 0 });
  w.most = Math.max(w.most, db);
  if (w.word === 'Too loud' && w.age < WORD_REST) return;
  if (!playing) Object.assign(w, newWord());
  else if (w.most >= QUIET_BELOW) Object.assign(w, { word: 'Good', ...(w.age > WORD_REST && { most: db, age: 0 }) });
  else if (w.age >= WORD_REST) Object.assign(w, { word: w.most > METER_FLOOR ? 'Quiet' : '', most: db, age: 0 });
}
