'use strict';
// Shapes: the layer that is one, and the effect that cuts a clip to one. Both have
// the same controls for the outline, and are drawn by shapes/paint.js.
// How these are written: catalog.js.

const SHAPE_KINDS = [
  ['oval', 'Circle'],
  ['box', 'Box'],
  ['triangle', 'Triangle'],
  ['diamond', 'Diamond'],
  ['sides', 'Many sides'],
  ['star', 'Star'],
  ['heart', 'Heart'],
  ['arrow', 'Arrow'],
  ['speech', 'Speech bubble'],
];

const onlyFor =
  (...kinds) =>
  (now) =>
    kinds.includes(now.shape);

// Where a shape is and what outline it has, in project pixels from the middle.
const shapeOutline = (w, h) => [
  pick('shape', 'Shape', 'oval', SHAPE_KINDS),
  num('x', 'Across', 0, [-960, 960], 'px', { step: 1, soft: true }),
  num('y', 'Down', 0, [-960, 960], 'px', { step: 1, soft: true }),
  num('w', 'Width', w, [1, 1920], 'px', { step: 1, soft: true, floor: 1 }),
  num('h', 'Height', h, [1, 1920], 'px', { step: 1, soft: true, floor: 1 }),
  num('turn', 'Turn', 0, [-180, 180], '°', { step: 0.5, soft: true }),
  num('round', 'Round corners', 0, [0, 100], '%', {
    shown: onlyFor('box', 'triangle', 'diamond', 'sides', 'star', 'arrow', 'speech'),
  }),
  num('sides', 'Sides', 6, [3, 12], '', { step: 1, whole: true, shown: onlyFor('sides') }),
  num('points', 'Points', 5, [3, 24], '', { step: 1, whole: true, shown: onlyFor('star') }),
  num('depth', 'Depth', 55, [5, 95], '%', { shown: onlyFor('star') }),
];

// What a layer made in the app is for: to be seen, or to clip or cut the picture below.
const LAYER_USES = [
  ['show', 'Show on top'],
  ['keep', 'Clip below'],
  ['hole', 'Cut a hole'],
];

// How a shape or text is colored. Looks are about these.
const PAINT_PARAMS = [
  pick('fill', 'Fill', 'color', [
    ['color', 'One color'],
    ['gradient', 'Gradient'],
    ['glow', 'Round gradient'],
    ['none', 'See-through'],
  ]),
  { ...color('tone', 'Color', '#8b7cff'), shown: (now) => now.fill !== 'none' },
  num('see', 'Opacity', 100, [0, 100], '%', { shown: (now) => now.fill !== 'none' }),
  ...[
    color('tone2', 'Second color', '#3ee6c8'),
    num('see2', 'Second opacity', 100, [0, 100], '%'),
    num('middle', 'Middle', 50, [1, 99], '%'),
    num('slant', 'Gradient angle', 90, [-180, 180], '°'),
  ].map((p) => ({
    ...p,
    shown: (now) => now.fill === 'gradient' || (now.fill === 'glow' && p.key !== 'slant'),
  })),
].map((p) => ({ ...p, shown: (now) => now.use === 'show' && (!p.shown || p.shown(now)) }));

const OUTLINE_PARAMS = [
  num('line', 'Outline', 0, [0, 100], 'px'),
  color('lineTone', 'Outline color', '#ffffff'),
  num('soft', 'Soft edge', 0, [0, 300], 'px'),
];

// What stays as it is when another look is put on.
const kept = (params) => params.map((p) => ({ ...p, keep: true }));

// Going along with a subject in the video below (subject/stick.js), for text and shapes.
const STICK_PARAMS = [
  { key: 'reel', label: 'Subject', type: 'reel', v: '' },
  { key: 'stuckAt', label: 'Where it was', type: 'place', v: null },
  pick('grows', 'Grow with it', 'same', [
    ['same', 'No'],
    ['along', 'Yes, as it gets closer'],
  ]),
  num('steady', 'Steady', 15, [0, 100], '%'),
].map((p) => ({ ...p, keep: true, onFace: true }));

const SHAPE_LAYER = {
  type: 'shape',
  kind: 'layer',
  name: 'Shape',
  about: 'A shape of its own, or one that clips the video below it',
  frame: { x: 'x', y: 'y', w: 'w', h: 'h', turn: 'turn' },
  face: 'stick',
  picksWhat: 'it should stick to',
  followed: (c, id, reel, on) => stickOn(c, id, reel, on, tl.playhead),
  followedHint: 'It moves along now. Drag it on the picture to place it',
  params: [
    ...kept([pick('use', 'Use it to', 'show', LAYER_USES), ...shapeOutline(480, 480)]),
    ...STICK_PARAMS,
    ...PAINT_PARAMS,
    ...OUTLINE_PARAMS,
  ],
};

const CUTOUT_EFFECT = {
  type: 'cutout',
  kind: 'video',
  group: 'Frame',
  name: 'Cut to a shape',
  about: 'Keep only a circle, a star or another shape of the picture',
  frame: SHAPE_LAYER.frame,
  cuts: true,
  demo: { shape: 'star', w: 1300, h: 980 },
  params: [
    pick('keep', 'Keep', 'in', [
      ['in', 'What is inside'],
      ['out', 'What is outside'],
    ]),
    ...shapeOutline(800, 800),
    ...OUTLINE_PARAMS,
  ],
};
