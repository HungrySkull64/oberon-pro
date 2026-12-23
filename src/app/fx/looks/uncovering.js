'use strict';
// Ready-made settings for the transitions that uncover the next clip, as in transitions.js.

const UNCOVERING_LOOKS = {
  // Shapes and wipes
  wipe: {
    'Hard edge': { soft: 0 },
    'Very soft': { soft: 60 },
    'Violet line': { soft: 0, line: 2, tone: '#8b7cff' },
    Waves: { edge: 'wavy', soft: 1, count: 5 },
    Sawtooth: { edge: 'zigzag', soft: 0, count: 12, deep: 8 },
    Slanted: { tilt: 25, soft: 2 },
  },
  circle: {
    'Closes in': { flip: 'back' },
    'Soft light': { soft: 45 },
    Rings: { rings: 5, soft: 3 },
    'With a white rim': { line: 3 },
  },
  shape: {
    Star: { shape: 'star' },
    'Spinning star': { shape: 'star', spin: 200, line: 4, tone: '#ffe14d' },
    'Many hearts': { many: 5 },
    Flower: { shape: 'flower', points: 6, spin: 90 },
    'Closing diamond': { shape: 'diamond', flip: 'back' },
    'Pink rimmed heart': { line: 5, tone: '#ff3c8e' },
  },
  clock: {
    'Two hands': { hands: 2 },
    Fan: { hands: 8 },
    'Opens like a fan': { way: 'both', from: 180 },
    Swirl: { hands: 4, twist: 200 },
  },
  spiral: {
    Tight: { turns: 11 },
    Loose: { turns: 2, soft: 12 },
    'Winds inward': { flip: 'back', turns: 5 },
  },
  blinds: {
    'All at once': { stagger: 0 },
    'One by one': { stagger: 100, count: 6 },
    'Fine and soft': { count: 30, soft: 40 },
    Slanted: { tilt: 35, way: 'middle' },
  },
  torn: {
    Newspaper: { tone: '#d9d2c0', strip: 9, rough: 80 },
    'Clean tear': { rough: 12, strip: 2, tilt: 5 },
    Shredded: { rough: 100, strip: 16, tilt: 25 },
  },
  // Patterns
  checker: {
    'In any order': { order: 'random', mixed: 100 },
    'Big board': { count: 4, grow: 'slides', each: 60 },
    'Small and soft': { count: 32, grow: 'fades', soft: 30 },
    'From the middle': { order: 'middle' },
  },
  honeycomb: {
    'Teal glow': { tone: '#3ee6c8', line: 8 },
    'No lines': { line: 0 },
    Swarm: { count: 34, order: 'random', mixed: 100, line: 0 },
  },
  dots: {
    Newsprint: { size: 14, each: 90 },
    'Big polka dots': { size: 170, order: 'random' },
    'From the middle': { order: 'middle' },
  },
  speckle: {
    'Fine sand': { size: 2, clumps: 30 },
    Snowfall: { size: 14, clumps: 0, soft: 15 },
    'Patches of mist': { size: 1, clumps: 95, soft: 45, wide: 200 },
  },
  brush: {
    'One wide stroke': { count: 1, bristle: 100, stagger: 0 },
    'Quick strokes': { count: 12, stagger: 25, tilt: -15 },
    'Neat roller': { count: 4, bristle: 10, tilt: 0 },
  },
  ink: {
    'One big drop': { drops: 1, feather: 45 },
    Splashes: { drops: 12, feather: 85, size: 60 },
    Watercolor: { soft: 35, line: 0, feather: 80 },
    'Violet ink': { tone: '#5a3ee6', line: 9 },
  },
  ember: {
    'Blue fire': { tone: '#2a6bff', tone2: '#c8f0ff' },
    'From one side': { across: 100 },
    'Thin and quick': { wide: 30, size: 60, char: 40 },
    'Green magic': { tone: '#2fe06a', tone2: '#f0ffb8', char: 20 },
  },
};
