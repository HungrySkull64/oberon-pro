'use strict';
// How the app suits the person using it: the size of its text, and whether it keeps
// animations calm. It belongs to this computer, so it is kept here and not in
// projects. No page elements here (comfort-window.js has the window).
const COMFORT_KEY = 'wavecut.comfort';
const TEXT_SIZES = [
  [1, 'Normal'],
  [1.15, 'Large'],
  [1.3, 'Larger'],
  [1.5, 'Largest'],
];

// calm: true or false once chosen; until then null, which does as the computer is set.
const NORMAL_COMFORT = { size: 1, calm: null };

// Reads what was kept, or the normal settings for anything missing or unreadable.
function readComfort(text) {
  try {
    const { size, calm } = JSON.parse(text) || {};
    return {
      size: TEXT_SIZES.some(([times]) => times === size) ? size : NORMAL_COMFORT.size,
      calm: typeof calm === 'boolean' ? calm : NORMAL_COMFORT.calm,
    };
  } catch {
    return { ...NORMAL_COMFORT };
  }
}

const comfort = readComfort(localStorage.getItem(COMFORT_KEY));
const computerIsCalm = matchMedia('(prefers-reduced-motion: reduce)');

// Whether to leave out movement nobody asked for. Ask each time: it can change while
// the app is open. styles/comfort.css does the same for animations in stylesheets.
const calmMotion = () => comfort.calm ?? computerIsCalm.matches;
