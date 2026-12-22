'use strict';
// Reading a song's shape from its waveform and beats: how full each bar is, where
// it winds down and where it gets going. It is what places a blend well: over the
// first song's ending and the second's build-up. No page elements here
// (test/mixes.test.js).

const FULL_BAR = 0.7; // of the usual, for a bar to count as in full swing
const BARS_TO_LOOK = 16; // a blend never cuts more than this off either song
const BARS_TO_COUNT = 4; // a quiet end or start shorter than this is just the music breathing

const barSeconds = (beat) => 240 / beat.bpm;
// The last bar line at or before media time t.
const barBefore = (beat, t) => beat.first + Math.floor((t - beat.first) / barSeconds(beat) + 1e-6) * barSeconds(beat);

// How full each bar between two media times is, from the first bar line on:
// [{ at, level }], level being beside the song's usual.
function barLevels(peaks, perSecond, beat, [from, to]) {
  const len = barSeconds(beat);
  const bars = [];
  for (let at = barBefore(beat, from + len - 1e-6); at + len <= to + 1e-6; at += len) {
    let sum = 0;
    const [a, b] = [Math.max(0, Math.floor(at * perSecond)), Math.floor((at + len) * perSecond)];
    for (let i = a; i < b; i++) sum += peaks[i] || 0;
    bars.push({ at, level: sum / Math.max(1, b - a) });
  }
  const sorted = bars.map((x) => x.level).sort((x, y) => x - y);
  const usual = sorted[Math.floor(sorted.length * 0.65)] || 1;
  return bars.map((x) => ({ at: x.at, level: x.level / usual }));
}

// Where a song's quiet ending begins, or null if it plays full to the end.
function windsDownAt(bars) {
  const last = bars.findLastIndex((x) => x.level >= FULL_BAR);
  const quiet = bars.length - 1 - last;
  return last >= 0 && quiet >= BARS_TO_COUNT && quiet <= BARS_TO_LOOK ? bars[last + 1].at : null;
}

// Where a song that starts quietly gets going, or null if it is full from the start.
function getsGoingAt(bars) {
  const first = bars.findIndex((x) => x.level >= FULL_BAR);
  return first >= BARS_TO_COUNT && first <= BARS_TO_LOOK ? bars[first].at : null;
}
