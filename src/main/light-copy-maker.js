'use strict';
// Makes a light copy of a heavy video with FFmpeg: at most 1080p, and with so many
// keyframes that any frame is quick to get at. It is made a piece at a time, so
// after quitting halfway it goes on where it was.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const { inputArgs } = require('./ffmpeg');
const { readFrom } = require('./frame-numbers');

const PIECE_SECONDS = 20;
const LONGEST = 1920; // pixels
const BACKGROUND = os.constants.priority.PRIORITY_LOW; // everything else goes first

// The size of the copy of a w x h video, which has the same shape.
function copySize(w, h) {
  const s = Math.min(1, LONGEST / Math.max(w, h));
  const even = (n) => Math.max(2, Math.round((n * s) / 2) * 2);
  return [even(w), even(h)];
}

// Frames in a piece, and pieces in the whole video.
function piecesOf({ fpsNum, fpsDen, duration }) {
  const frames = Math.max(1, Math.round((PIECE_SECONDS * fpsNum) / fpsDen));
  return { frames, count: Math.max(1, Math.ceil((duration * fpsNum) / fpsDen / frames)) };
}

// Frame n of the copy is the frame the engine's player shows as number n
// (engine/core/src/player.rs): the same start, rate and way to fill gaps.
function pieceArgs(file, video, n, out, hardware) {
  const { fpsNum, fpsDen, width, height, deep } = video;
  const { frames } = piecesOf(video);
  const from = readFrom(n * frames, [fpsNum, fpsDen]);
  return [
    ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'],
    ...(hardware ? ['-hwaccel', 'auto'] : []),
    ...['-ss', from.time, ...inputArgs(file), '-map', '0:v:0', '-an', '-sn'],
    ...[
      '-vf',
      `${from.filter},scale=${copySize(width, height).join(':')}:flags=bilinear,format=yuv420p${deep ? '10le' : ''}`,
    ],
    ...['-fps_mode', 'passthrough', '-frames:v', String(frames)],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'fastdecode', '-crf', '23', '-g', '15', '-bf', '0'],
    ...['-f', 'h264', out],
  ];
}

function readNote(files) {
  try {
    const { pieces, bytes } = JSON.parse(fs.readFileSync(files.note, 'utf8'));
    if (fs.statSync(files.pictures).size >= bytes) return { pieces, bytes };
  } catch {
    /* not begun */
  }
  return { pieces: 0, bytes: 0 };
}

const sizeOf = (file) => fs.statSync(file, { throwIfNoEntry: false })?.size || 0;

// { done, stop }: `done` settles with true once the copy `files.done` is there,
// or false when it was stopped. progress(0..1) says how far it is; mayGoOn() is
// asked before each piece.
function makeCopy({ ffmpeg, file, video, files, progress, mayGoOn = () => true }) {
  let child = null;
  let stopped = false;

  const run = (args) =>
    new Promise((ok, failed) => {
      child = spawn(ffmpeg, args, { stdio: 'ignore', windowsHide: true });
      child.on('error', failed);
      child.on('exit', (code) => ok(code === 0));
      try {
        os.setPriority(child.pid, BACKGROUND);
      } catch {
        /* it is only slower for the rest */
      }
    });

  // Some computers offer hardware decoding that then gives no pictures at all.
  let hardware = true;
  async function makePiece(n) {
    for (;;) {
      const ok = await run(pieceArgs(file, video, n, files.part, hardware));
      if (stopped || (ok && sizeOf(files.part))) return;
      if (!hardware) {
        // The length is often rounded up, so the last piece can be empty.
        if (ok && n > 0) return;
        throw new Error('FFmpeg could not read the video');
      }
      hardware = false;
    }
  }

  async function make() {
    const { count } = piecesOf(video);
    let { pieces, bytes } = readNote(files);
    if (sizeOf(files.pictures)) fs.truncateSync(files.pictures, bytes);
    for (; pieces < count; progress(pieces / count)) {
      if (!mayGoOn()) throw new Error('The disk is nearly full');
      await makePiece(pieces);
      if (stopped) return false;
      await append(files.part, files.pictures);
      pieces++;
      bytes = sizeOf(files.pictures);
      fs.writeFileSync(files.note, JSON.stringify({ pieces, bytes }));
    }
    const rate = `${video.fpsNum}/${video.fpsDen}`;
    const quiet = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];
    const join = [...quiet, '-framerate', rate, '-f', 'h264', '-i', files.pictures, '-c', 'copy', '-f', 'mp4'];
    const joined = await run([...join, files.part]);
    if (stopped) return false;
    if (!joined) throw new Error('FFmpeg could not finish the copy');
    fs.renameSync(files.part, files.done);
    fs.rmSync(files.pictures, { force: true });
    fs.rmSync(files.note, { force: true });
    return true;
  }

  return {
    done: make().finally(() => {
      if (fs.existsSync(files.part)) fs.rmSync(files.part, { force: true, maxRetries: 5 });
    }),
    stop() {
      stopped = true;
      child?.kill('SIGKILL');
    },
  };
}

const append = (from, to) =>
  new Promise((ok, failed) => {
    if (!sizeOf(from)) {
      ok();
      return;
    }
    fs.createReadStream(from)
      .on('error', failed)
      .pipe(fs.createWriteStream(to, { flags: 'a' }))
      .on('error', failed)
      .on('finish', ok);
  });

module.exports = { copySize, piecesOf, makeCopy };
