'use strict';
// Text as a layer of its own. Drawn by shapes/paint.js.
// How these are written: catalog.js.

const TEXT_LAYER = {
  type: 'text',
  kind: 'layer',
  name: 'Text',
  about: 'Words on the picture, or words the video below shows through',
  frame: { x: 'x', y: 'y', w: 'wide', size: 'size', turn: 'turn' },
  face: 'stick',
  picksWhat: 'it should stick to',
  followed: (c, id, reel, on) => stickOn(c, id, reel, on, tl.playhead),
  followedHint: 'It moves along now. Drag it on the picture to place it',
  params: [
    ...kept([
      words('words', 'Words', 'Your text'),
      pick('use', 'Use it to', 'show', LAYER_USES),
      num('x', 'Across', 0, [-960, 960], 'px', { step: 1, soft: true }),
      num('y', 'Down', 0, [-960, 960], 'px', { step: 1, soft: true }),
      num('size', 'Size', 140, [8, 600], 'px', { step: 1, soft: true, floor: 1 }),
      num('wide', 'Wrap width', 960, [40, 1920], 'px', { step: 1, soft: true, floor: 1 }),
      num('turn', 'Turn', 0, [-180, 180], '°', { step: 0.5, soft: true }),
    ]),
    ...STICK_PARAMS,
    font('font', 'Font', 'Arial'),
    pick('weight', 'Weight', '700', [
      ['300', 'Light'],
      ['400', 'Normal'],
      ['700', 'Bold'],
      ['900', 'Heavy'],
    ]),
    pick('lean', 'Style', 'normal', [
      ['normal', 'Upright'],
      ['italic', 'Italic'],
    ]),
    pick('caps', 'Letters', 'typed', [
      ['typed', 'As typed'],
      ['upper', 'ALL CAPITALS'],
    ]),
    pick('align', 'Lines', 'center', [
      ['left', 'To the left'],
      ['center', 'In the middle'],
      ['right', 'To the right'],
    ]),
    num('spacing', 'Letter spacing', 0, [-20, 100], '%'),
    num('leading', 'Line height', 115, [60, 250], '%'),
    ...PAINT_PARAMS.map((p) => (p.key === 'tone' ? { ...p, v: '#ffffff' } : p)),
    ...OUTLINE_PARAMS.map((p) => (p.key === 'lineTone' ? { ...p, v: '#000000' } : p)),
    ...[
      pick('say', 'Words show', 'all', [
        ['all', 'All at once'],
        ['light', 'All, the one being said lights up'],
        ['box', 'All, with a box behind the one being said'],
        ['fill', 'All, and light up one by one'],
        ['come', 'One by one'],
      ]),
      { ...color('sayTone', 'Lit color', '#ffe14d'), shown: (now) => ['light', 'box', 'fill'].includes(now.say) },
      {
        ...pick('sayMove', 'Movement', 'none', [
          ['none', 'None'],
          ['pop', 'Each word pops'],
          ['bounce', 'Each word bounces'],
        ]),
        shown: (now) => byWord(now),
      },
    ].map((p) => ({ ...p, fold: 'Word by word' })),
    ...[
      num('back', 'Box opacity', 0, [0, 100], '%'),
      color('backTone', 'Box color', '#0b0b12'),
      num('backRoom', 'Room around', 30, [0, 200], 'px'),
      num('backRound', 'Round corners', 30, [0, 100], '%'),
    ].map((p) => ({ ...p, fold: 'Box behind', shown: (now) => now.use === 'show' })),
  ],
};
