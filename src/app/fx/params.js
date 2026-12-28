'use strict';
// The kinds of control an effect can have.

// A slider: v is the starting value; soft sliders accept typed values beyond their ends.
const num = (key, label, v, [min, max], unit = '', more = {}) => ({
  key,
  label,
  type: 'number',
  v,
  min,
  max,
  unit,
  step: (max - min) / 200,
  // Pitch and time are heard in steps of "twice as much", so their sliders move that way.
  log: (unit === 'Hz' || unit === 'ms') && min > 0 && max / min >= 20,
  ...more,
});
const color = (key, label, v) => ({ key, label, type: 'color', v });
// Text that is typed, and a font by name.
const words = (key, label, v) => ({ key, label, type: 'words', v });
const font = (key, label, v) => ({ key, label, type: 'font', v });
// An area drawn on the picture (areas/loops.js).
const loops = (key, label) => ({ key, label, type: 'loops', v: '' });
// Kinds that reach a shader as a number or a color. A curve or a look file reaches it
// as a table instead (see `table` in catalog.js).
const isPlainParam = (p) => p.type === 'number' || p.type === 'color' || p.type === 'choice';
// options: [value, name], or [value, name, group] in a long list.
const pick = (key, label, v, options) => ({ key, label, type: 'choice', v, options });

// How far along its slider a value sits (0..1; a soft slider's can lie beyond),
// and the value at a place on the slider.
function alongOf(p, v) {
  if (p.log) return Math.log(Math.max(v, p.min * 1e-3) / p.min) / Math.log(p.max / p.min);
  return (v - p.min) / (p.max - p.min);
}
function valueAlong(p, x) {
  if (p.log) return p.min * Math.pow(p.max / p.min, x);
  return p.min + (p.max - p.min) * x;
}
