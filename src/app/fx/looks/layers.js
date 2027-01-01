'use strict';
// Ready-made settings for text and shapes: { layer: { name: values } }. They leave
// the words, the shape and its place alone (see `keep` in effects/shape.js).

const LAYER_LOOKS = {
  shape: {
    'Violet to teal': { fill: 'gradient' },
    Sunset: { fill: 'gradient', tone: '#ff5f6d', tone2: '#ffc371' },
    'Fades away': { fill: 'gradient', tone: '#0b0b12', tone2: '#0b0b12', see2: 0 },
    Glass: { tone: '#ffffff', see: 18, line: 3 },
    Ring: { fill: 'none', line: 16 },
    Glow: { fill: 'glow', tone: '#ffffff', tone2: '#8b7cff', see2: 0 },
  },
  text: {
    Caption: { back: 80 },
    'Yellow caption': { tone: '#ffe14d', weight: '900', caps: 'upper', line: 10 },
    Outlined: { line: 10 },
    'Violet to teal': { fill: 'gradient', tone: '#8b7cff', weight: '900' },
    'Only an outline': { fill: 'none', line: 5, lineTone: '#ffffff', weight: '900' },
    'Wide title': { weight: '300', caps: 'upper', spacing: 35 },
    Sticker: { tone: '#0b0b12', back: 100, backTone: '#3ee6c8', backRound: 100, weight: '900' },
    'Word lights up': { line: 12, weight: '900', say: 'light' },
    'Word in a box': { line: 8, weight: '900', say: 'box', sayTone: '#8b7cff' },
    'Word by word': { line: 12, weight: '900', say: 'come' },
    'Word pops': { line: 12, weight: '900', say: 'light', sayMove: 'pop' },
    'Word bounces': { line: 12, weight: '900', say: 'come', sayMove: 'bounce' },
  },
};
