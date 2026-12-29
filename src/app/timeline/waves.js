'use strict';
// The waveforms on the timeline's clips. One that hasn't changed is used again: drawing
// them takes far longer than the rest of the timeline.
const WAVE_PER_SECOND = 100;

let waves = new Map(); // clip id -> { says, peaks, canvas }, of the clips drawn last
let wavesUsed = new Map(); // those drawn now

// All that a clip's waveform depends on, besides its sound.
const waveSays = (c, w, h) =>
  JSON.stringify([w, h, trackKind(c.track), c.in, c.out, c.speed, c.ramp, c.back, findEffect(c, 'volume')]);

function waveCanvas(c, w) {
  const h = trackById(c.track).h - 10;
  const says = waveSays(c, w, h);
  const last = waves.get(c.id);
  const same = last && last.says === says && last.peaks === c.m.peaks;
  const wave = same ? last : { says, peaks: c.m.peaks, canvas: drawWave(c, w, h) };
  wavesUsed.set(c.id, wave);
  return wave.canvas;
}

// Call it once all clips are drawn: only their waveforms are kept.
function forgetWaves() {
  waves = wavesUsed;
  wavesUsed = new Map();
}

// Draws a clip's sound as a waveform, scaled by its volume.
function drawWave(c, w, h) {
  const cv = make('canvas', 'wave');
  const audio = trackKind(c.track) === 'audio';
  const width = Math.min(Math.ceil(w), 8000);
  cv.width = width;
  cv.height = h;
  cv.style.width = `${w}px`; // a very long one is drawn smaller and stretched
  const g = cv.getContext('2d');
  g.fillStyle = audio ? 'rgba(62, 230, 200, .6)' : 'rgba(232, 232, 242, .25)';
  const p = c.m.peaks;
  const mid = audio ? h / 2 : h - 2;
  const amp = audio ? h / 2 - 2 : h / 2.4;
  const at = (x) => mediaTime(c, c.start + (x / width) * clipLen(c));
  for (let x = 0; x < width; x++) {
    const [t0, t1] = rising(at(x), at(x + 1));
    let v = 0;
    for (let i = Math.floor(t0 * WAVE_PER_SECOND); i <= Math.floor(t1 * WAVE_PER_SECOND) && i < p.length; i++)
      v = Math.max(v, p[i] || 0);
    const y = Math.min(1, v * clipGain(c, t0)) * amp;
    if (audio) g.fillRect(x, mid - y, 1, Math.max(1, 2 * y));
    else g.fillRect(x, mid - y, 1, Math.max(1, y));
  }
  return cv;
}
