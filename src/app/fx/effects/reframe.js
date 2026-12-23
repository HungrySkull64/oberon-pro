'use strict';
// Reframe: fills a frame of another shape with part of the picture, and follows the subject
// with it, like a camera. The sums are in reframe/camera.js. The effects before it work on
// the picture as it was shot, those after it on what is in the frame.
// How these are written: catalog.js.

// A track for the library's sample scene: its little boat (fx/thumbs.js).
const SAMPLE_TRACK = {
  ...{ rate: [30, 1], first: 0, end: 30, cuts: [], picked: [] },
  looks: [[0, 0.23, 0.44, 0.42, 0.76, 0.32]],
};

const REFRAME_EFFECT = {
  type: 'reframe',
  kind: 'video',
  group: 'Frame',
  name: 'Reframe',
  about: 'Fill the frame and keep a person or a thing in it, for turning a wide video into a vertical one',
  words: 'vertical crop follow auto track shorts reels portrait square pan',
  single: true,
  early: true,
  reframes: true,
  face: 'reframe',
  demo: { size: 210, track: SAMPLE_TRACK },
  setUp: (c, id) => watchClip(c, id),
  follow: (...what) => watchPicked(...what),
  params: [
    { key: 'track', label: 'Subject', type: 'track', v: null, keep: true, onFace: true },
    num('size', 'Closer', 100, [100, 300], '%', { step: 1 }),
    num('steady', 'Steady camera', 50, [0, 100], '%'),
    num('x', 'Move across', 0, [-100, 100], '%'),
    num('y', 'Move down', 0, [-100, 100], '%'),
  ],
};
