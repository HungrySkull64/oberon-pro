'use strict';
// How the shots and the words of a social clip move, as keyframes (fx/keys.js) for
// ordinary effects. Every move is { effect: { control: [[seconds, value, ease], …] } },
// for something that lasts `len` seconds; `turn` counts the shots, to go the other way
// every second time. No page elements here (test/social-lay-out.test.js).

const steadily = (a, b, len, ease = 'linear') => [
  [0, a, ease],
  [len, b],
];

const SHOT_MOVES = {
  // Lands with a bang and creeps on.
  punch: (len) => ({
    transform: {
      scale: [
        [0, 126, 'out'],
        [Math.min(0.3, len / 2), 105, 'linear'],
        [len, 112],
      ],
    },
  }),
  bounce: (len, turn) => {
    const lean = turn % 2 ? 1 : -1;
    const landed = Math.min(0.4, len / 2);
    return {
      transform: {
        scale: [
          [0, 78, 'back'],
          [landed, 98, 'linear'],
          [len, 102],
        ],
        rotation: [
          [0, lean * 7, 'back'],
          [landed, lean * 1.5, 'linear'],
          [len, lean * 0.5],
        ],
      },
    };
  },
  glitch: (len) => ({
    transform: { scale: steadily(106, 114, len) },
    split: {
      amount: [
        [0, 46, 'out'],
        [Math.min(0.35, len / 2), 5, 'linear'],
        [len, 5],
      ],
    },
  }),
  // Leaning is only as far as the enlarged picture still covers the corners.
  sway: (len, turn) => {
    const lean = turn % 2 ? 1.3 : -1.3;
    return { transform: { scale: steadily(110, 114, len), rotation: steadily(-lean, lean, len, 'smooth') } };
  },
  closer: (len, turn) => ({
    transform: { scale: turn % 2 ? steadily(108, 100, len, 'smooth') : steadily(100, 108, len, 'smooth') },
  }),
  drift: (len, turn) => ({
    transform: { scale: steadily(108, 111, len), x: turn % 2 ? steadily(-24, 24, len) : steadily(24, -24, len) },
  }),
};

// The controls that make something at height y grow from its own middle: the frame grows
// from the middle of the picture, so it is moved back by as much.
const growing = (y, scale) => ({
  scale,
  y: scale.map(([t, v, ease]) => [t, y * (1 - v / 100), ease]),
});

// How see-through words are: they take `into` seconds to show and leave just before the next
// ones, except where those are the first or the last. The very first picture is what people
// see before they tap, so its words are there at once.
function showing(len, into, { first, last }) {
  const keys = [];
  if (!first) keys.push([0, 0, 'smooth'], [into, 100, 'linear']);
  if (!last) keys.push([Math.max(into, len - 0.15), 100, 'linear'], [len, 0]);
  return keys.length ? { opacity: { amount: keys } } : {};
}

// How words come in: for `len` seconds, at a height of `y` below the middle. `ends`: whether
// they are the { first, last } ones of the clip.
const WORD_MOVES = {
  slam: (len, y, ends) => ({
    transform: growing(y, [
      [0, ends.first ? 118 : 170, 'out'],
      [0.22, 100],
    ]),
    ...showing(len, 0.1, ends),
  }),
  pop: (len, y, ends) => ({
    transform: growing(y, [
      [0, ends.first ? 80 : 20, 'back'],
      [0.35, 100],
    ]),
    ...showing(len, 0.08, ends),
  }),
  rise: (len, y, ends) => ({
    transform: {
      y: [
        [0, ends.first ? 40 : 90, 'out'],
        [0.4, 0],
      ],
    },
    ...showing(len, 0.25, ends),
  }),
  fade: (len, y, ends) => ({
    transform: growing(y, steadily(96, 102, len)),
    ...showing(len, 0.6, ends),
  }),
};

// A move as effects, for a clip whose media starts at `from`.
function moveEffects(move, from) {
  return Object.entries(move).map(([type, controls]) => {
    const keys = Object.entries(controls).map(([key, list]) => [
      key,
      list.map(([t, v, ease = 'linear']) => ({ t: from + t, v, ease })),
    ]);
    const rest = keys.map(([key, list]) => [key, list[list.length - 1].v]);
    return { ...makeEffect(type, Object.fromEntries(rest)), keys: Object.fromEntries(keys) };
  });
}
