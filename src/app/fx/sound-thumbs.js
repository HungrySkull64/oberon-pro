'use strict';
// The small pictures of sound effects and sound blends in the Effects panel.

const SOUND_COLUMNS = 48;
const soundPoses = new Map(); // effect type -> { still, moving: [shape at each pose] }
// How many shapes are worked out for one time through a tile's move. Those that learn
// take longer, and only fade in and out.
const posesOf = (type) => (demoSource(type).learns ? 6 : 20);

const mixShapes = (a, b, x) =>
  a.map((from, i) => Object.fromEntries(Object.entries(from).map(([k, v]) => [k, v + (b[i][k] - v) * x])));

// A sound effect's shape `t` seconds into its move. Each pose is worked out once, the
// first time it is needed, as some effects take a while.
function soundPose(type, t) {
  if (!soundPoses.has(type)) soundPoses.set(type, { moving: [] });
  const poses = soundPoses.get(type);
  const shape = (at) => shapeAfter(type, tileValues(type, at), SOUND_COLUMNS, at || 0);
  if (t === null) return (poses.still ||= shape(null));
  const seconds = tileSeconds(type);
  const count = posesOf(type);
  const pose = (i) => (poses.moving[i % count] ||= shape(((i % count) / count) * seconds));
  const at = ((t % seconds) / seconds) * count;
  return mixShapes(pose(Math.floor(at)), pose(Math.floor(at) + 1), at % 1);
}

// The left side goes up and the right side down; bass is violet and treble teal. A
// steady tone moves up and down with its pitch.
function drawSoundThumb(g, type, t) {
  const { w, h } = THUMB;
  g.fillStyle = '#13131d';
  g.fillRect(0, 0, w, h);
  const wide = w / SOUND_COLUMNS;
  const { tone } = demoSource(type);
  soundPose(type, t).forEach(({ left, right, bright, pitch }, i) => {
    const up = Math.max(1, left * h * 0.46);
    const down = Math.max(1, right * h * 0.46);
    const middle = tone ? h * (0.5 - Math.max(-0.3, Math.min(0.3, pitch * 3))) : h / 2;
    g.fillStyle = mixColors('#8b7cff', '#3ee6c8', bright);
    g.fillRect(i * wide, middle - up, wide * 0.62, up + down);
  });
}

// Two waveforms, one giving way to the other as the mix does it. `t` runs a
// line along them.
function drawBlendThumb(g, type, t) {
  const { w, h } = THUMB;
  g.fillStyle = '#13131d';
  g.fillRect(0, 0, w, h);
  const levels = MIX_LEVELS[SOUND_TRANSITION_BY_TYPE.get(type).mix] || MIX_LEVELS[type === 'smart' ? 'bass' : 'smooth'];
  const echo = type === 'echo';
  for (let x = 0; x < w; x += 4) {
    const p = between(x / w, 0.15, 0.85);
    const beat = 1 - ((x % 24) / 24) * 0.7;
    const hit = Math.floor(x / 24) - 4;
    const first = echo ? (hit < 0 ? 1 : Math.pow(0.6, hit + 1)) : levels.leaving(p);
    const second = echo ? +(hit >= 0) : levels.arriving(p);
    const wild = type === 'dissolve' ? 0.6 + 0.4 * Math.sin(x * 1.7) : beat;
    g.fillStyle = '#8b7cff';
    g.fillRect(x, h * 0.48 - first * wild * h * 0.36, 2.5, Math.max(1, first * wild * h * 0.36));
    g.fillStyle = '#3ee6c8';
    g.fillRect(x, h * 0.52, 2.5, Math.max(1, second * wild * h * 0.36));
  }
  if (type === 'smart') {
    g.fillStyle = '#e8e8f2';
    g.font = '22px sans-serif';
    g.fillText('✦', w - 28, 26);
  }
  if (t === null) return;
  g.fillStyle = '#e8e8f2';
  g.fillRect(((t % 1.8) / 1.8) * w, 0, 1.5, h);
}
