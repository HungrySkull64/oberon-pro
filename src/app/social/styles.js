'use strict';
// The styles a social clip can have: how it is cut, how its shots move and change over,
// its colors, and how its words look. Plain data; everything in it is an ordinary effect
// or transition, so all of it can be changed on the timeline (put there by lay-out.js).
//
//   pace      seconds a shot lasts, about; with a song it becomes a number of beats
//   rhythm    the shots in turn, in halves of that: 1 is a quick one, 2 a usual one
//   grade     effects on every shot: [type, values]
//   move      how a shot moves (moves.js), and how its words come in: wordsMove
//   changes   transitions in turn, { type, dir, len, set (settings) }; null is a plain cut
//   words     the look of the words, as values of a text layer
//   captions  what is different for captions of what is said
//   backdrop  a gradient the shots lie on, as values of a shape
//   bar       colors of the line that fills as the clip plays

const SHAKEN = { type: 'shake', len: 0.4, set: { amount: 60, speed: 200, zoom: 40, split: 80 } }; // like a bass hit

const SOCIAL_STYLES = {
  punch: {
    name: 'Punch',
    about: 'Loud capitals, fast cuts and zooms that hit',
    ...{ pace: 1.2, rhythm: [2, 1, 1, 2, 2, 1, 1, 2] },
    grade: [
      ['light', { contrast: 28, blacks: -10, whites: 10 }],
      ['color', { vibrance: 45, saturation: 8 }],
    ],
    ...{ move: 'punch', wordsMove: 'slam' },
    changes: [null, SHAKEN, { type: 'whip', dir: 'left', len: 0.3 }, null, { type: 'zoom', len: 0.35 }],
    words: { font: 'Impact', weight: '400', caps: 'upper', leading: 112, line: 11, say: 'light', sayTone: '#ffe14d' },
    captions: {},
    bar: ['#ffe14d', '#ff9f43'],
  },
  pop: {
    name: 'Pop',
    about: 'Cards that bounce over bright color, with sticker words',
    ...{ pace: 1.5, rhythm: [2, 2, 1, 1, 2] },
    grade: [
      ['color', { vibrance: 40, warmth: 6 }],
      ['crop', { left: 6, right: 6, top: 6, bottom: 6, round: 14 }],
      ['shadow', { distance: 14, angle: 90, soft: 60, dark: 45 }],
    ],
    ...{ move: 'bounce', wordsMove: 'pop' },
    changes: [null],
    words: {
      ...{ font: 'Arial', weight: '900', tone: '#0b0b12', turn: -4, leading: 108 },
      ...{ back: 100, backTone: '#ffe14d', backRound: 45, backRoom: 34 },
    },
    captions: { turn: 0 },
    backdrop: { fill: 'gradient', tone: '#ff4f8b', tone2: '#8b7cff', slant: 60 },
  },
  neon: {
    name: 'Neon',
    about: 'Night colors, glowing words and signal glitches',
    ...{ pace: 1.4, rhythm: [2, 2, 1, 1] },
    grade: [
      ['light', { exposure: -0.3, contrast: 30 }],
      ['wheels', { shX: 40, shY: 12, hlX: 18, hlY: 24, contrast: 26, saturation: 18 }],
      ['vignette', { amount: 45 }],
    ],
    ...{ move: 'glitch', wordsMove: 'slam' },
    changes: [null, { type: 'signal', len: 0.4 }],
    words: {
      ...{ font: 'Arial', weight: '900', caps: 'upper', leading: 106 },
      ...{ line: 8, lineTone: '#7a5cff', say: 'light', sayTone: '#3ee6c8' },
      glow: '#8b7cff',
    },
    captions: { sayTone: '#3ee6c8' },
    bar: ['#8b7cff', '#3ee6c8'],
  },
  wave: {
    name: 'Wave',
    about: 'Waves roll from shot to shot, in teal and amber',
    ...{ pace: 1.8, rhythm: [2, 2, 2, 1, 1] },
    grade: [['wheels', { shX: 34, shY: -30, mdX: -8, mdY: 6, hlX: -30, hlY: 22, contrast: 16 }]],
    ...{ move: 'sway', wordsMove: 'rise' },
    changes: [{ type: 'break', dir: 'left', len: 0.7 }, null, { type: 'break', dir: 'up', len: 0.7 }, null],
    words: {
      ...{ font: 'Arial', weight: '900', tone: '#0b0b12', leading: 108 },
      ...{ back: 100, backTone: '#3ee6c8', backRound: 60, backRoom: 34 },
    },
    captions: {},
    bar: ['#3ee6c8', '#8b7cff'],
  },
  clean: {
    name: 'Clean',
    about: 'Bright and calm, with neat words on white',
    ...{ pace: 2, rhythm: [2] },
    grade: [
      ['curves', { all: '0 0, 25 23, 60 68, 100 100' }],
      ['wheels', { saturation: 10, alX: 4 }],
    ],
    ...{ move: 'closer', wordsMove: 'rise' },
    changes: [{ type: 'push', dir: 'left', len: 0.4 }, null, { type: 'push', dir: 'up', len: 0.4 }],
    words: {
      ...{ font: 'Arial', weight: '700', tone: '#0b0b12', leading: 122 },
      ...{ back: 100, backTone: '#ffffff', backRound: 30, backRoom: 32 },
    },
    captions: {},
  },
  film: {
    name: 'Film',
    about: 'Soft light, grain and slow dissolves, like a memory',
    ...{ pace: 2.6, rhythm: [2] },
    grade: [
      ['wheels', { shX: 16, shY: -8, hlX: -18, hlY: 10, saturation: -8 }],
      ['curves', { all: '0 7, 25 24, 75 79, 100 95' }],
      ['leak', { amount: 38, size: 45 }],
      ['grain', { amount: 14, size: 3 }],
      ['vignette', { amount: 40 }],
    ],
    ...{ move: 'drift', wordsMove: 'fade' },
    changes: [
      { type: 'dissolve', len: 0.6 },
      { type: 'defocus', len: 0.6 },
    ],
    words: { font: 'Georgia', weight: '700', lean: 'italic', tone: '#fff3dc', leading: 118, glow: '#000000' },
    captions: {},
  },
};
