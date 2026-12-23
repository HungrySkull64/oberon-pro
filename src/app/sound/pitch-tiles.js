'use strict';
// The pictures of the pitch view: time to the right, pitch upwards, loudness as color.
// Made in tiles as they come into sight, at a few levels of detail, and kept for a while.

const PITCH_RANGE = [40, 20000]; // Hz from bottom to top
const PITCH_ROWS = 256;
const PITCH_COLUMNS = 256; // in one tile
const PITCH_DB = [-88, -18]; // from dark to bright
const FINEST_STEP = 128; // samples from one column to the next, doubled for each level
const TILES_KEPT = 160;
const READ_SLICE = 6; // ms of work before the window gets a turn

// How far up a pitch is (0..1), and the pitch at a height.
const heightOfPitch = (hz) => Math.log(hz / PITCH_RANGE[0]) / Math.log(PITCH_RANGE[1] / PITCH_RANGE[0]);
const pitchAtHeight = (x) => PITCH_RANGE[0] * Math.pow(PITCH_RANGE[1] / PITCH_RANGE[0], within(x, [0, 1]));

// The step between columns so that every pixel has at least one of its own.
function stepForZoom(pixelsPerSecond) {
  let step = FINEST_STEP;
  while (step < AUDIO_RATE / pixelsPerSecond) step *= 2;
  return step;
}

// The rows' colors: the panel's dark, violet, teal, then nearly white.
const PITCH_COLORS = (() => {
  const stops = [
    [0, 11, 11, 18],
    [0.38, 74, 62, 150],
    [0.68, 62, 230, 200],
    [1, 240, 255, 250],
  ];
  return Array.from({ length: 256 }, (_, i) => {
    const x = i / 255;
    const n = Math.max(
      1,
      stops.findIndex((s) => s[0] >= x),
    );
    const [a, b] = [stops[n - 1], stops[n]];
    return [1, 2, 3].map((k) => a[k] + ((b[k] - a[k]) * (x - a[0])) / (b[0] - a[0]));
  });
})();

// How bright each row is (0..255), top row first, from the strength of every pitch.
// High pitches are naturally weaker, so they count a little more.
function brightRows(power) {
  const rows = new Uint8Array(PITCH_ROWS);
  const [least, most] = PITCH_DB;
  for (let y = 0; y < PITCH_ROWS; y++) {
    const [low, high] = [pitchAtHeight(1 - (y + 1) / PITCH_ROWS), pitchAtHeight(1 - y / PITCH_ROWS)];
    const [a, b] = [(low * SPECTRUM) / FX_RATE, (high * SPECTRUM) / FX_RATE];
    const k = Math.floor((a + b) / 2);
    const part = (a + b) / 2 - k;
    let p = power[k] * (1 - part) + (power[k + 1] || 0) * part;
    for (let n = Math.ceil(a); n <= b; n++) p = Math.max(p, power[n]);
    const db = 10 * Math.log10(p + 1e-14) + 3 * Math.log2(high / 1000);
    rows[y] = 255 * within((db - least) / (most - least), [0, 1]);
  }
  return rows;
}

const PIECES_HEARD = 3; // for a column that stands for more than one piece

// How strong every pitch is in the `step` samples from `from` on.
async function columnPower(reader, from, step) {
  const pieces = Math.min(PIECES_HEARD, Math.ceil(step / SPECTRUM));
  const all = new Float64Array(HALF + 1);
  const power = new Float64Array(HALF + 1);
  const [re, im] = [new Float64Array(SPECTRUM), new Float64Array(SPECTRUM)];
  for (let n = 0; n < pieces; n++) {
    const middle = from + Math.round((step * (n + 0.5)) / pieces);
    const s = await reader.read(middle - HALF, SPECTRUM);
    for (let i = 0; i < SPECTRUM; i++) {
      re[i] = s[2 * i] * spectrumWindow[i];
      im[i] = s[2 * i + 1] * spectrumWindow[i];
    }
    fourier(re, im, 1);
    spectrumPowers(re, im, power);
    for (let k = 0; k <= HALF; k++) all[k] = Math.max(all[k], power[k]);
  }
  return all;
}

// Reads any stretch of a sound; going forward carries on with the same player.
function soundReader(m) {
  let player = null;
  let s = NO_SOUND; // what was read last, starting with sample frame `first`
  let first = 0;
  const end = () => first + s.length / 2;
  const restart = (at) => {
    player?.stop();
    player = makePlayer(m, { w: 2, h: 2 }, { video: false });
    player.start(at / AUDIO_RATE);
    s = NO_SOUND;
    first = at;
  };
  const forgetTo = (at) => {
    const gone = within(at - first, [0, s.length / 2]);
    s = s.subarray(2 * gone);
    first += gone;
  };
  return {
    m,
    // Silence before the start and after the end.
    async read(from, frames) {
      const at = Math.max(0, from);
      if (!player || at < first || at > end() + 2 * AUDIO_RATE) restart(at);
      forgetTo(at);
      while (end() < from + frames) {
        const more = player.readAudio(AUDIO_RATE / 2);
        if (!more.length && player.ended()) break;
        if (more.length) s = spliced(s, more);
        else await pause(4);
        forgetTo(at);
      }
      const out = new Float32Array(2 * frames);
      const gap = first - from; // below 0 once the sound is over
      if (gap >= 0 && gap < frames) out.set(s.subarray(0, 2 * (frames - gap)), 2 * gap);
      return out;
    },
    stop: () => player?.stop(),
  };
}
