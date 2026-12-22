'use strict';
// Finds and follows subjects in a process of its own, so the window stays smooth. All of
// it happens on this computer: nothing is sent anywhere.
//
// It is given { id, do, ... } and answers { id, done } or { id, error }:
//   open    { video: { file, rate, still }, ffmpeg }    which video the rest is about
//   pick    { frame, things }                           -> the outline of each thing
//   follow  { frame, things, end }                      sends { id, frames, seen } as it goes
// { stop: true } ends the following under way, which then answers as usual.
const os = require('os');
const { SIZE } = require('./frames');
const { openGraphs } = require('./graphs');
const { createFollower } = require('./follower');

const SEEN = { w: 480, h: 270 };
const TELL_EVERY = 250; // ms

// The window, and whatever else is open, goes first.
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);

let graphs = null;
let follower = null;
let stopped = false;

const say = (message) => process.parentPort.postMessage(message);

// A small copy of a picture, to show what is being followed.
function smallPicture(picture) {
  const { w, h } = SEEN;
  const out = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = 3 * (Math.floor((y * SIZE) / h) * SIZE + Math.floor((x * SIZE) / w));
      for (let c = 0; c < 3; c++) out[4 * (y * w + x) + c] = picture[from + c];
    }
  return { w, h, pixels: out };
}

async function follow({ id, frame, things, end }) {
  stopped = false;
  let frames = [];
  let told = performance.now();
  for await (const next of follower.follow(frame, things, end)) {
    if (stopped) break;
    frames.push({ frame: next.frame, outline: next.outline });
    if (performance.now() - told < TELL_EVERY) continue;
    say({ id, frames, seen: smallPicture(next.picture), on: follower.on() });
    frames = [];
    told = performance.now();
  }
  say({ id, frames });
}

const jobs = {
  open: ({ video, ffmpeg }) => {
    graphs ||= openGraphs();
    follower = createFollower(graphs, { ...video, ffmpeg });
  },
  pick: ({ frame, things }) => follower.pick(frame, things),
  follow,
};

let last = Promise.resolve(); // one job at a time
process.parentPort.on('message', ({ data }) => {
  if (data.stop) {
    stopped = true;
    return;
  }
  last = last.then(async () => {
    try {
      say({ id: data.id, done: true, answer: await jobs[data.do](data) });
    } catch (e) {
      say({ id: data.id, error: e.message });
    }
  });
});
