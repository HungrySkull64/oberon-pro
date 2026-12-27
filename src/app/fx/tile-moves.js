'use strict';
// What each effect does in its tile while the mouse is over it: some of its controls
// move, so the tile shows what they are for. A control starts at the value it has in
// the still picture (`demo`, see catalog.js), visits the values listed here, and goes
// back. Every effect needs an entry.
//
//   [a, b, …]   the values to visit, evenly spread over the time it takes
//   TURN        once all the way round, for angles
//   seconds     how long it takes, if not about a second for each value
//   set         controls that are different all the while

const TURN = 'turn';

const PICTURE_MOVES = {
  transform: { x: [-420, 380], y: [150, -120], scale: [40, 85], rotation: [25, -35] },
  opacity: { amount: [0, 100] },
  blend: { mode: ['screen', 'multiply', 'difference', 'color-dodge'], seconds: 4 },
  crop: { left: [0, 52], right: [52, 0], top: [22, 0], bottom: [0, 22], round: [100, 10] },
  tilt: { swing: TURN, lean: [-20, 25], seconds: 4 },
  shadow: { angle: TURN, line: [0, 40] },
  cutout: { shape: ['heart', 'speech', 'sides'], turn: [20, -20, 10], w: [900, 1500, 1000], seconds: 4 },
  isolate: { mix: [0, 0], seconds: 3.2 },
  steady: { strength: [0, 100, 100], seconds: 4 },
  reframe: { x: [90, 0], size: [150, 260], seconds: 3.6 },
  cover: { room: [100, 0], how: ['blur', 'squares'] },
  backdrop: { size: [40, 96] },

  light: { exposure: [-2, 1.6], contrast: [70, -40] },
  color: { warmth: [-90, 90], saturation: [-100, 90] },
  threetone: { shadows: ['#6a2f9f', '#1f7a55'], highlights: ['#50d0e8', '#ffa0c8'], amount: [100, 100] },
  mono: { amount: [0, 100], reds: [0, 100], blues: [0, -100] },
  invert: { areaX: [-25, 125], set: { area: 'side', areaSoft: 4 } },
  levels: { black: [0, 55], white: [45, 100] },
  posterize: { steps: [12, 2, 8] },
  threshold: { level: [15, 85] },
  colorswap: { to: ['#8b7cff', '#ffe14d', '#ff3c8e'] },
  keepcolor: { range: [0, 60] },
  rainbow: { spread: [200, 10], amount: [70, 70] },
  wheels: { shX: [-45, -55, 45], shY: [-55, 45, 55], hlX: [45, 55, -45], hlY: [55, -45, -55] },
  curves: { all: ['0 35, 25 40, 75 60, 100 65', '0 0, 25 2, 75 98, 100 100'], blue: ['0 0, 100 100', '0 45, 100 60'] },
  huecurves: { hue: ['70 50, 85 95, 100 50', '70 50, 85 50, 100 50'], sat: ['2 5, 20 5, 50 50, 80 50', '2 50, 50 50'] },
  lut: { amount: [0, 0, 100] },
  cameralog: { mix: [0, 0], exposure: [0, 0.8] },
  picked: { turn: TURN },

  gradmap: {
    dark: ['#2e0b1e', '#06281f'],
    mid: ['#ff3c8e', '#3ee6c8'],
    bright: ['#ffe9b0', '#f4ffb8'],
  },
  gradwash: { angle: TURN, amount: [95, 40] },

  split: { angle: TURN, amount: [110, 20] },
  prism: { amount: [100, 0], center: [100, 40] },
  greenscreen: { range: [0, 0] },
  lumacut: { level: [5, 95] },

  blur: { radius: [0, 130] },
  motionblur: { angle: TURN, length: [60, 380] },
  glow: { amount: [0, 200], radius: [40, 170] },
  sharpen: { amount: [0, 300] },
  zoomblur: { amount: [5, 80], x: [25, 75], y: [35, 65], spin: [35, -35] },
  lensblur: { radius: [0, 110], glow: [100, 200] },
  miniature: { at: [15, 95] },

  ripple: { height: [5, 130] },
  bulge: { x: [12, 88], y: [35, 70], amount: [90, -70] },
  twirl: { angle: [-360, 360], seconds: 3.4 },
  mirror: { sides: [2, 12], angle: TURN, seconds: 4 },
  shake: { amount: [0, 110], turn: [0, 9] },
  lens: { amount: [-90, 100] },
  haze: { amount: [0, 190] },
  glass: { kind: ['blocks', 'drops', 'ribs'], bend: [220, 60, 200], angle: [0, 60, 30], seconds: 4 },
  tunnel: { kind: ['planet', 'tunnel', 'tunnel'], seconds: 4.8 },
  pixelate: { size: [70, 230, 90], shape: ['hexagons', 'squares', 'circles'], seconds: 4 },
  tile: { across: [1, 6], down: [1, 6], turn: [0, 20] },
  slices: { amount: [0, -80] },

  grain: { amount: [15, 100], size: [4, 20] },
  vignette: { amount: [0, 100], size: [60, 20] },
  tape: { amount: [10, 100], lines: [10, 100], bleed: [0, 100] },
  flash: { tone: ['#ff7ab0', '#7af0dc'], set: { rate: 1.6, start: 40 }, seconds: 2.5 },
  leak: { amount: [60, 200], a: ['#ffd24a', '#ff3c5a'], b: ['#ff7a3c', '#8b7cff'] },
  halftone: { size: [16, 95], angle: [75, 0] },
  ledwall: { size: [24, 110], roll: [0, 60] },
  sketch: { mix: [0, 100], width: [2, 12] },
  paint: { size: [2, 60, 25], canvas: [0, 80, 40] },

  driftwave: { amount: [20, 100], size: [30, 90] },
  undertow: { swirl: [-100, 100], amount: [100, 40] },
  neon: { dim: [0, 100], a: ['#ff3c8e', '#ffd24a'], amount: [40, 200] },
  glitch: { amount: [15, 100] },
  shallows: { light: [20, 200], sway: [0, 90] },
  afterglow: { reach: [0, 100], size: [140, 20] },
  riptide: { length: [0, 1000], curl: [0, 100] },
};

const SOUND_MOVES = {
  rescue: { noise: [0, 0], even: [0, 0], level: [-20, -20] },
  denoise: { amount: [0, 0] },
  wind: { amount: [0, 0], cut: [20, 20] },
  dry: { amount: [0, 0, 60] },
  hum: { depth: [0, 0] },
  clicks: { amount: [0, 0] },
  spots: { strength: [0, 100, 100] },
  unclip: { top: [0, 0] },
  gate: { threshold: [-80, -80] },
  deess: { amount: [0, 0, 60] },

  polish: { punch: [0, 60], clear: [0, 100], air: [0, 100], level: [-8, 4] },
  even: { strength: [0, 100], level: [-22, -8] },
  leveler: { threshold: [0, -45], gain: [0, 10] },
  limiter: { boost: [0, 28] },
  equalizer: { g1: [15, -20], g3: [-15, 5], g5: [-20, 20] },
  eq: { low: [18, 0, -18], mid: [-18, 12, 0], high: [-18, -12, 18] },
  air: { amount: [0, 100], freq: [6000, 1000] },
  bass: { amount: [0, 24], grit: [0, 100] },

  volume: { level: [-40, 6] },
  pan: { pos: [100, -100] },
  width: { width: [0, 300] },
  middle: { keep: ['sides', 'middle'] },

  room: { size: [10, 100], mix: [0, 90] },
  echo: { time: [90, 220], repeat: [70, 20], mix: [80, 60] },
  bounce: { time: [60, 200], repeat: [85, 60] },
  nextroom: { door: [100, 0] },

  pitch: { shift: [-12, 20] },
  harmony: { one: [4, 19], two: [-5, -24], level: [0, 100] },
  ring: { freq: [20, 300], mix: [100, 100] },
  synthvoice: { voice: ['chord', 'whisper'], note: [60, 400] },
  talk: { vowel: [0, 100], set: { move: 0 } },

  phone: { mix: [0, 100] },
  speaker: { kind: ['radio', 'megaphone', 'tannoy'], push: [20, 100, 60] },
  vinyl: { crackle: [0, 60], hiss: [0, 100], bend: [0, 100] },
  drive: { amount: [0, 100] },
  crush: { bits: [10, 1, 4] },
  cut: { low: [20, 1800], high: [20000, 20000] },

  sweep: { freq: [12000, 60] },
  wah: { low: [60, 1500], peak: [90, 20], set: { kind: 'time', speed: 6 } },
  chorus: { mix: [0, 100], time: [4, 40], depth: [100, 100] },
  phaser: { speed: [1, 10], mix: [0, 90] },
  tremble: { speed: [4, 24], depth: [20, 100] },
  wobble: { drift: [0, 100], flutterSpeed: [3, 16] },
  orbit: { speed: [0.6, 3.5] },

  pump: { depth: [0, 100], length: [30, 100] },
  chop: { open: [100, 20], bpm: [300, 600] },
  stutter: { times: [2, 12], fade: [0, 90] },
  backwards: { length: [60, 150, 500] },
  tapestop: { speed: [100, 25] },

  submerge: { depth: [0, 100] },
  tide: { speed: [0.6, 3.5], amount: [20, 100] },
  whirlpool: { time: [45, 160], climb: [-12, 12], mix: [30, 95] },
  siren: { sing: [0, 100], shift: [-12, 24], mix: [20, 100] },
  shoreline: { waves: [10, 100], speed: [1, 4], pull: [0, 100] },
};

const TILE_MOVES = { ...PICTURE_MOVES, ...SOUND_MOVES };
const tilePaths = (type) => Object.entries(TILE_MOVES[type]).filter(([key]) => key !== 'set' && key !== 'seconds');

// How long an effect's move takes, before it starts again.
function tileSeconds(type) {
  const each = tilePaths(type).map(([, path]) => (path === TURN ? 3 : (path.length + 1) * 0.9));
  return TILE_MOVES[type].seconds || Math.max(2, ...each);
}

// Control p at x (0..1) of the way through its move.
function movedValue(p, still, path, x) {
  if (path === TURN) return ((still + x * 360 + 540) % 360) - 180;
  const stops = [still, ...path, still];
  const keys = stops.map((v, i) => ({ t: i / (stops.length - 1), v, ease: 'smooth' }));
  return valueAt({ params: {}, keys: { [p.key]: keys } }, p, x);
}

// The control values for an effect's tile, `t` seconds after the mouse came over it.
// null is the still picture.
function tileValues(type, t) {
  const { demo = {} } = EFFECT_BY_TYPE.get(type);
  if (t === null) return demo;
  const x = (t / tileSeconds(type)) % 1;
  const values = { ...demo, ...TILE_MOVES[type].set };
  for (const [key, path] of tilePaths(type)) {
    const p = effectParam(type, key);
    values[key] = movedValue(p, values[key] ?? p.v, path, x);
  }
  return values;
}
