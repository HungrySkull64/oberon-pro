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
  ...more,
});
const color = (key, label, v) => ({ key, label, type: 'color', v });
const pick = (key, label, v, options) => ({ key, label, type: 'choice', v, options });
