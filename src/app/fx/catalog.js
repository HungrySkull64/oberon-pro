'use strict';
// Every effect Wave Cut Pro has, and the small helpers that read and change a
// clip's effects. A clip starts with none: `clip.effects` is a list of
// { id, type, on, params }, applied top to bottom. The list and its entries are
// always replaced, never changed in place, so a plain copy of a clip is safe.
//
// To add an effect: describe it here, then write its look in shaders.js
// (pictures) or its sound in sound.js. The library, the controls, the preview
// and the export all follow from that.

// A slider: v is the starting value; soft sliders accept typed values beyond their ends.
const num = (key, label, v, min, max, unit = '', more = {}) => ({ key, label, type: 'number', v, min, max, unit, step: (max - min) / 200, ...more });
const color = (key, label, v) => ({ key, label, type: 'color', v });
const pick = (key, label, v, options) => ({ key, label, type: 'choice', v, options });

const BLEND_MODES = [
  ['source-over', 'Normal'], ['screen', 'Screen'], ['lighter', 'Add'], ['lighten', 'Lighten'], ['color-dodge', 'Dodge'],
  ['multiply', 'Multiply'], ['darken', 'Darken'], ['color-burn', 'Burn'],
  ['overlay', 'Overlay'], ['soft-light', 'Soft light'], ['hard-light', 'Hard light'],
  ['difference', 'Difference'], ['exclusion', 'Exclusion'],
  ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Color'], ['luminosity', 'Brightness'],
];

// kind: 'video' or 'audio'. demo: values that make the library's thumbnail show
// what it does. single: a clip only ever needs one.
const EFFECTS = [
  // ---- Frame ----
  { type: 'transform', kind: 'video', group: 'Frame', name: 'Transform', about: 'Move, resize and turn the picture', single: true,
    demo: { scale: 62, rotation: -10 },
    params: [num('x', 'Across', 0, -960, 960, 'px', { step: 1, soft: true }), num('y', 'Down', 0, -960, 960, 'px', { step: 1, soft: true }),
      num('scale', 'Size', 100, 0, 300, '%', { step: 0.5, soft: true, floor: 0 }), num('rotation', 'Turn', 0, -180, 180, '°', { step: 0.5, soft: true })] },
  { type: 'opacity', kind: 'video', group: 'Frame', name: 'Opacity', about: 'See through to the track below', single: true, demo: { amount: 45 },
    params: [num('amount', 'Opacity', 100, 0, 100, '%')] },
  { type: 'blend', kind: 'video', group: 'Frame', name: 'Blend', about: 'How this picture mixes with the track below', single: true, demo: { mode: 'overlay' },
    params: [pick('mode', 'Mode', 'screen', BLEND_MODES)] },

  // ---- Color ----
  { type: 'light', kind: 'video', group: 'Color', name: 'Light', about: 'Exposure, contrast, highlights and shadows', demo: { exposure: 0.5, contrast: 45 },
    params: [num('exposure', 'Exposure', 0, -4, 4, 'EV'), num('contrast', 'Contrast', 0, -100, 100), num('highlights', 'Highlights', 0, -100, 100),
      num('shadows', 'Shadows', 0, -100, 100), num('whites', 'Whites', 0, -100, 100), num('blacks', 'Blacks', 0, -100, 100)] },
  { type: 'color', kind: 'video', group: 'Color', name: 'Color', about: 'Warmth, tint, saturation and hue', demo: { warmth: 50, saturation: 50 },
    params: [num('warmth', 'Warmth', 0, -100, 100), num('tint', 'Tint', 0, -100, 100), num('vibrance', 'Vibrance', 0, -100, 100),
      num('saturation', 'Saturation', 0, -100, 100), num('hue', 'Hue', 0, -180, 180, '°')] },
  { type: 'threetone', kind: 'video', group: 'Color', name: 'Three Tone', about: 'Push shadows, midtones and highlights toward their own colors',
    demo: { shadows: '#1f5f8f', highlights: '#e0a060' },
    params: [color('shadows', 'Shadows', '#808080'), color('mids', 'Midtones', '#808080'), color('highlights', 'Highlights', '#808080'), num('amount', 'Strength', 60, 0, 100, '%')] },
  { type: 'mono', kind: 'video', group: 'Color', name: 'Black & White', about: 'Choose how bright each color turns out',
    params: [num('amount', 'Amount', 100, 0, 100, '%'), num('reds', 'Reds', 0, -100, 100), num('greens', 'Greens', 0, -100, 100), num('blues', 'Blues', 0, -100, 100)] },
  { type: 'invert', kind: 'video', group: 'Color', name: 'Invert', about: 'Turn colors inside out', params: [num('amount', 'Amount', 100, 0, 100, '%')] },

  // ---- Gradients ----
  { type: 'gradmap', kind: 'video', group: 'Gradients', name: 'Gradient Map', about: 'Repaint dark to bright with three colors',
    params: [color('dark', 'Dark', '#0b0b2e'), color('mid', 'Middle', '#8b7cff'), color('bright', 'Bright', '#d8fff6'), num('amount', 'Amount', 100, 0, 100, '%')] },
  { type: 'gradwash', kind: 'video', group: 'Gradients', name: 'Gradient Wash', about: 'Lay a two-color gradient over the picture',
    params: [color('from', 'From', '#8b7cff'), color('to', 'To', '#3ee6c8'), num('angle', 'Angle', 45, -180, 180, '°'),
      pick('mode', 'Mix', 'screen', [['normal', 'Normal'], ['screen', 'Screen'], ['multiply', 'Multiply'], ['overlay', 'Overlay'], ['color', 'Color']]),
      num('amount', 'Amount', 55, 0, 100, '%')] },

  // ---- Chromatics ----
  { type: 'split', kind: 'video', group: 'Chromatics', name: 'Color Split', about: 'Pull red and blue apart', demo: { amount: 60 },
    params: [num('amount', 'Distance', 14, 0, 120, 'px'), num('angle', 'Angle', 0, -180, 180, '°')] },
  { type: 'prism', kind: 'video', group: 'Chromatics', name: 'Prism', about: 'Rainbow fringes that grow toward the edges', demo: { amount: 75 },
    params: [num('amount', 'Amount', 35, 0, 100, '%'), num('center', 'Clear center', 20, 0, 100, '%')] },

  // ---- Blur and glow ----
  { type: 'blur', kind: 'video', group: 'Blur & Glow', name: 'Blur', about: 'Soft focus', demo: { radius: 60 }, params: [num('radius', 'Radius', 20, 0, 200, 'px')] },
  { type: 'motionblur', kind: 'video', group: 'Blur & Glow', name: 'Streak Blur', about: 'Smear in one direction', demo: { length: 220 },
    params: [num('length', 'Length', 80, 0, 400, 'px'), num('angle', 'Angle', 0, -180, 180, '°')] },
  { type: 'glow', kind: 'video', group: 'Blur & Glow', name: 'Glow', about: 'Bright parts spill light', demo: { amount: 120, radius: 90 },
    params: [num('amount', 'Amount', 60, 0, 200, '%'), num('radius', 'Spread', 50, 0, 200, 'px'), num('from', 'Starts at', 55, 0, 100, '%'), color('tone', 'Tone', '#ffffff')] },
  { type: 'sharpen', kind: 'video', group: 'Blur & Glow', name: 'Sharpen', about: 'Crisper detail', demo: { amount: 250, radius: 14 },
    params: [num('amount', 'Amount', 60, 0, 300, '%'), num('radius', 'Radius', 2, 0.5, 20, 'px')] },

  // ---- Distortion ----
  { type: 'ripple', kind: 'video', group: 'Distortion', name: 'Ripple', about: 'Rolling waves through the picture', demo: { height: 46, length: 420 },
    params: [num('height', 'Height', 18, 0, 200, 'px'), num('length', 'Wavelength', 260, 20, 1200, 'px'), num('speed', 'Speed', 0.5, -4, 4, 'Hz'), num('angle', 'Angle', 0, -180, 180, '°')] },
  { type: 'bulge', kind: 'video', group: 'Distortion', name: 'Bulge', about: 'Swell out or pinch in',  demo: { amount: 80 },
    params: [num('amount', 'Amount', 50, -100, 100, '%'), num('radius', 'Radius', 60, 5, 150, '%'), num('x', 'Center across', 50, 0, 100, '%'), num('y', 'Center down', 50, 0, 100, '%')] },
  { type: 'twirl', kind: 'video', group: 'Distortion', name: 'Twirl', about: 'Spin the middle like water down a drain', demo: { angle: 160 },
    params: [num('angle', 'Angle', 90, -720, 720, '°'), num('radius', 'Radius', 70, 5, 150, '%'), num('x', 'Center across', 50, 0, 100, '%'), num('y', 'Center down', 50, 0, 100, '%')] },
  { type: 'mirror', kind: 'video', group: 'Distortion', name: 'Mirror', about: 'Reflect one side onto the other, or into a kaleidoscope', demo: { sides: 6 },
    params: [num('sides', 'Sides', 1, 1, 16, '', { step: 1, whole: true }), num('angle', 'Angle', 0, -180, 180, '°')] },
  { type: 'pixelate', kind: 'video', group: 'Distortion', name: 'Mosaic', about: 'Big square pixels', demo: { size: 110 }, params: [num('size', 'Size', 24, 1, 200, 'px')] },
  { type: 'shake', kind: 'video', group: 'Distortion', name: 'Shake', about: 'Handheld wobble', demo: { amount: 60, turn: 5 },
    params: [num('amount', 'Amount', 14, 0, 120, 'px'), num('turn', 'Turn', 0.6, 0, 10, '°'), num('speed', 'Speed', 6, 0.2, 20, 'Hz'), num('zoom', 'Hide edges', 4, 0, 30, '%')] },

  // ---- Texture ----
  { type: 'grain', kind: 'video', group: 'Texture', name: 'Film Grain', about: 'Living film texture', demo: { amount: 70, size: 14 },
    params: [num('amount', 'Amount', 25, 0, 100, '%'), num('size', 'Size', 2, 1, 20, 'px'), num('hue', 'Color', 0, 0, 100, '%')] },
  { type: 'vignette', kind: 'video', group: 'Texture', name: 'Vignette', about: 'Darker corners', demo: { amount: 85 },
    params: [num('amount', 'Amount', 50, -100, 100, '%'), num('size', 'Size', 55, 0, 100, '%'), num('soft', 'Softness', 60, 1, 100, '%')] },
  { type: 'tape', kind: 'video', group: 'Texture', name: 'Worn Tape', about: 'Scanlines, bleeding color and tracking wobble', demo: { amount: 100 },
    params: [num('amount', 'Wear', 50, 0, 100, '%'), num('lines', 'Scanlines', 35, 0, 100, '%'), num('bleed', 'Color bleed', 50, 0, 100, '%')] },

  // ---- Our own ----
  { type: 'driftwave', kind: 'video', group: 'Wave Cut Originals', name: 'Drift', about: 'Liquid currents carry the picture, light splitting on every crest',
    demo: { amount: 90 },
    params: [num('amount', 'Current', 40, 0, 100, '%'), num('size', 'Wave size', 50, 5, 100, '%'), num('light', 'Crest light', 45, 0, 100, '%'), num('speed', 'Speed', 40, 0, 200, '%')] },
  { type: 'undertow', kind: 'video', group: 'Wave Cut Originals', name: 'Undertow', about: 'Drags light toward the center in long trails', demo: { amount: 80 },
    params: [num('amount', 'Pull', 45, 0, 100, '%'), num('swirl', 'Swirl', 20, -100, 100, '%'), num('glow', 'Glow', 50, 0, 100, '%')] },
  { type: 'neon', kind: 'video', group: 'Wave Cut Originals', name: 'Neon Reef', about: 'Outlines light up in two glowing colors', demo: { dim: 80 },
    params: [color('a', 'Color one', '#8b7cff'), color('b', 'Color two', '#3ee6c8'), num('amount', 'Glow', 100, 0, 200, '%'), num('dim', 'Dim picture', 70, 0, 100, '%')] },
  { type: 'glitch', kind: 'video', group: 'Wave Cut Originals', name: 'Signal Break', about: 'Bursts of torn, shifted, color-split blocks', demo: { amount: 100, rate: 100 },
    params: [num('amount', 'Damage', 50, 0, 100, '%'), num('rate', 'How often', 50, 0, 100, '%'), num('speed', 'Speed', 10, 1, 30, '/s')] },

  // ---- Sound ----
  { type: 'volume', kind: 'audio', group: 'Level', name: 'Volume', about: 'Louder or quieter', demo: { level: -9 }, single: true, params: [num('level', 'Level', 0, -60, 15, 'dB', { step: 0.1 })] },
  { type: 'pan', kind: 'audio', group: 'Level', name: 'Pan', about: 'Left or right', demo: { pos: -75 }, params: [num('pos', 'Position', 0, -100, 100)] },
  { type: 'leveler', kind: 'audio', group: 'Level', name: 'Leveler', about: 'Evens out loud and quiet, good on voices',
    params: [num('threshold', 'Starts at', -24, -60, 0, 'dB'), num('ratio', 'Strength', 4, 1, 20, ':1'), num('attack', 'Attack', 8, 0.1, 100, 'ms'), num('release', 'Release', 160, 10, 1000, 'ms'), num('gain', 'Boost', 4, 0, 24, 'dB')] },
  { type: 'gate', kind: 'audio', group: 'Level', name: 'Quiet Gaps', about: 'Silences room noise between words', demo: { threshold: -14, release: 30 },
    params: [num('threshold', 'Below', -42, -80, 0, 'dB'), num('release', 'Fade', 180, 10, 1000, 'ms')] },
  { type: 'eq', kind: 'audio', group: 'Tone', name: 'Tone', about: 'Bass, middle and treble', demo: { low: -18, high: 8 },
    params: [num('low', 'Bass', 0, -18, 18, 'dB'), num('mid', 'Middle', 0, -18, 18, 'dB'), num('high', 'Treble', 0, -18, 18, 'dB')] },
  { type: 'cut', kind: 'audio', group: 'Tone', name: 'Low & High Cut', about: 'Remove rumble or hiss', demo: { low: 500 },
    params: [num('low', 'Cut below', 80, 20, 2000, 'Hz', { step: 1 }), num('high', 'Cut above', 20000, 200, 20000, 'Hz', { step: 10 })] },
  { type: 'drive', kind: 'audio', group: 'Tone', name: 'Drive', about: 'Warmth into distortion', params: [num('amount', 'Drive', 35, 0, 100, '%'), num('mix', 'Mix', 100, 0, 100, '%')] },
  { type: 'phone', kind: 'audio', group: 'Tone', name: 'Phone Call', about: 'Thin, crunchy phone speaker', params: [num('mix', 'Amount', 100, 0, 100, '%')] },
  { type: 'echo', kind: 'audio', group: 'Space', name: 'Echo', about: 'Repeats that fade away',
    params: [num('time', 'Time', 320, 20, 1500, 'ms'), num('repeat', 'Repeats', 40, 0, 95, '%'), num('mix', 'Mix', 35, 0, 100, '%')] },
  { type: 'room', kind: 'audio', group: 'Space', name: 'Room', about: 'Reverb, from a small room to a cathedral',
    params: [num('size', 'Size', 60, 0, 100, '%'), num('damp', 'Softness', 45, 0, 100, '%'), num('mix', 'Mix', 30, 0, 100, '%')] },
  { type: 'submerge', kind: 'audio', group: 'Wave Cut Originals', name: 'Submerge', about: 'Sound from below the surface',
    params: [num('depth', 'Depth', 65, 0, 100, '%'), num('sway', 'Sway', 40, 0, 100, '%')] },
  { type: 'tide', kind: 'audio', group: 'Wave Cut Originals', name: 'Tide', about: 'Sound rolls in and out, side to side', demo: { amount: 100, speed: 1.2 },
    params: [num('amount', 'Amount', 60, 0, 100, '%'), num('speed', 'Speed', 0.25, 0.02, 4, 'Hz')] },
];
const EFFECT_BY_TYPE = new Map(EFFECTS.map((e) => [e.type, e]));

// Transition styles. dirs: it can go in four directions.
const TRANSITIONS = [
  { type: 'dissolve', name: 'Dissolve', about: 'Fades in, fades out, or melts one clip into the next' },
  { type: 'black', name: 'Through Black', about: 'Dips to black in between' },
  { type: 'white', name: 'Through White', about: 'Flashes to white in between' },
  { type: 'wipe', name: 'Wipe', about: 'A soft edge uncovers the next clip', dirs: true },
  { type: 'slide', name: 'Slide Over', about: 'The next clip slides in on top', dirs: true },
  { type: 'push', name: 'Push', about: 'The next clip pushes this one out', dirs: true },
  { type: 'whip', name: 'Whip', about: 'A fast blurred camera swing', dirs: true },
  { type: 'zoom', name: 'Zoom Through', about: 'Rushes forward into the next clip' },
  { type: 'defocus', name: 'Defocus', about: 'Blurs out of one clip and into the next' },
  { type: 'break', name: 'Wave Break', about: 'A wave rolls across and leaves the next clip behind it', dirs: true, own: true },
  { type: 'signal', name: 'Signal Break', about: 'Torn blocks flip over to the next clip', own: true },
];
const TRANSITION_BY_TYPE = new Map(TRANSITIONS.map((t) => [t.type, t]));
const DIRECTIONS = [['left', 'Left'], ['right', 'Right'], ['up', 'Up'], ['down', 'Down']];

// ---------- A clip's effects ----------

let nextEffectId = 1;
function makeEffect(type, params = {}) {
  const def = EFFECT_BY_TYPE.get(type);
  return { id: nextEffectId++, type, on: true, params: { ...Object.fromEntries(def.params.map((p) => [p.key, p.v])), ...params } };
}

const clipEffects = (c, kind) => (c.effects || []).filter((e) => e.on && EFFECT_BY_TYPE.get(e.type)?.kind === kind);
const findEffect = (c, type) => (c.effects || []).find((e) => e.on && e.type === type);

// Keeps a value inside what its control allows.
function clampParam(p, v) {
  if (p.type !== 'number') return v;
  if (p.whole) v = Math.round(v);
  if (p.soft) return p.floor === undefined ? v : Math.max(p.floor, v);
  return Math.max(p.min, Math.min(p.max, v));
}

function withEffect(effects, e) {
  const def = EFFECT_BY_TYPE.get(e.type);
  if (def.single && effects.some((x) => x.type === e.type)) return effects;
  return [...effects, e];
}
const withoutEffect = (effects, id) => effects.filter((e) => e.id !== id);
const withParam = (effects, id, key, v) => effects.map((e) => (e.id === id ? { ...e, params: { ...e.params, [key]: v } } : e));
// Moves effect `id` so it sits just before `beforeId` (or last).
function reordered(effects, id, beforeId) {
  if (id === beforeId) return effects;
  const e = effects.find((x) => x.id === id);
  const rest = effects.filter((x) => x.id !== id);
  const i = rest.findIndex((x) => x.id === beforeId);
  rest.splice(i < 0 ? rest.length : i, 0, e);
  return rest;
}

const STILL = { x: 0, y: 0, scale: 100, rotation: 0 };
// How a clip's picture sits in the frame: place, see-through and blend mode.
function clipPlacement(c) {
  const t = c && findEffect(c, 'transform');
  const o = c && findEffect(c, 'opacity');
  const b = c && findEffect(c, 'blend');
  return { ...STILL, ...(t && t.params), opacity: o ? o.params.amount / 100 : 1, blend: b ? b.params.mode : 'source-over' };
}
// A clip's loudness as a multiplier (its waveform is drawn with it).
function clipGain(c) {
  const v = findEffect(c, 'volume');
  return v ? Math.pow(10, v.params.level / 20) : 1;
}
