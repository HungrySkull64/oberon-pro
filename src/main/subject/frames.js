'use strict';
// A video's pictures for the subject model: SIZE x SIZE red, green and blue, whatever
// the video's own shape. Frames are numbered as the engine does (read_from in
// engine/core/src/player.rs).
const { spawn } = require('child_process');

const SIZE = 1024;
const BYTES = SIZE * SIZE * 3;
const READ_BEFORE = 3; // frames, as in the engine
const BACKWARD = 24; // frames held at once when going back

// `count` frames from `first` on, one after another; fewer if the video ends.
async function* framesFrom({ file, ffmpeg, rate, still }, first, count) {
  const early = Math.min(first, READ_BEFORE);
  const at = still ? [] : ['-ss', (((first - early) * rate[1]) / rate[0]).toFixed(6)];
  const args = ['-hide_banner', '-nostdin', '-loglevel', 'error', ...at, '-i', file, '-map', '0:v:0', '-an', '-sn'];
  const steady = `fps=fps=${rate.join('/')}:start_time=0:round=near,trim=start_frame=${early}`;
  const filter = `${still ? '' : `${steady},`}scale=${SIZE}:${SIZE}:flags=bilinear`;
  const out = ['-frames:v', String(count), '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'];
  const proc = spawn(ffmpeg, [...args, '-vf', filter, ...out], {
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  });
  const failed = new Promise((_, no) => {
    proc.on('error', no);
  });
  failed.catch(() => {}); // reported by the race below
  try {
    let picture = Buffer.allocUnsafe(BYTES);
    let filled = 0;
    let frame = first;
    const chunks = proc.stdout[Symbol.asyncIterator]();
    for (;;) {
      const { value: chunk, done } = await Promise.race([chunks.next(), failed]);
      if (done) return;
      for (let i = 0; i < chunk.length;) {
        const n = chunk.copy(picture, filled, i);
        i += n;
        filled += n;
        if (filled < BYTES) break;
        yield { frame: frame++, picture };
        picture = Buffer.allocUnsafe(BYTES);
        filled = 0;
      }
    }
  } finally {
    proc.kill();
  }
}

// The frames before `end`, the last first, down to `first`.
async function* framesBack(video, first, end) {
  for (let to = end; to > first; to -= BACKWARD) {
    const from = Math.max(first, to - BACKWARD);
    const some = [];
    for await (const f of framesFrom(video, from, to - from)) some.push(f);
    yield* some.reverse();
  }
}

// The same frames, read up to `count` ahead while others are being worked on.
async function* readAhead(frames, count) {
  const coming = [];
  const ask = () => {
    const next = frames.next();
    next.catch(() => {}); // reported when its turn comes
    coming.push(next);
  };
  for (let i = 0; i < count; i++) ask();
  try {
    for (;;) {
      const { value, done } = await coming.shift();
      if (done) return;
      ask();
      yield value;
    }
  } finally {
    await frames.return();
  }
}

// The same frames, `count` at a time; the last group can be smaller.
async function* inGroups(frames, count) {
  let group = [];
  for await (const frame of frames) {
    group.push(frame);
    if (group.length < count) continue;
    yield group;
    group = [];
  }
  if (group.length) yield group;
}

module.exports = { SIZE, framesFrom, framesBack, inGroups, readAhead };
