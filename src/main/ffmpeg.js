'use strict';
// Where the FFmpeg program is, and how it is given a file to read. In order:
// OBERON_FFMPEG, the copy that ships with the app (resources/ffmpeg), the one
// `npm run ffmpeg` downloads (build/ffmpeg), then whatever is on the PATH.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { enginePath } = require('./engine');

const EXE = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';

function ffmpegPath() {
  const candidates = [
    process.env.OBERON_FFMPEG,
    process.resourcesPath && path.join(process.resourcesPath, 'ffmpeg', EXE),
    path.join(__dirname, '..', '..', 'build', 'ffmpeg', EXE),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || 'ffmpeg';
}

// The kinds of file FFmpeg may open; engine/core/src/ffmpeg.rs says why, and
// test/untrusted.test.js checks that this is the same list.
const FORMATS = [
  'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,asf,flv,live_flv,kux,mpeg,mpegts,mpegvideo,m4v,h264,hevc,vc1,av1,obu,ivf',
  'dv,mxf,gxf,nut,rm,wtv,mjpeg,mp3,wav,w64,aiff,flac,ogg,aac,loas,ac3,eac3,dts,dtshd,truehd,mlp,caf,amr,au,ape,wv,tta',
  'tak,mpc,mpc8,xwma,dsf,image2,png_pipe,apng,jpeg_pipe,jpeg_mpf,jpegls_pipe,j2k_pipe,jpegxl_pipe,jpegxl_anim,gif',
  'gif_pipe,webp_pipe,webp_anim,bmp_pipe,tiff_pipe,qoi_pipe,psd_pipe,ico,iamf',
].join();

const LIMITS = ['-format_whitelist', FORMATS];

// The words that give FFmpeg a file the app recorded itself: nothing but that file on
// this computer is read. Options for reading it go before these.
const inputArgs = (file) => ['-protocol_whitelist', 'file', ...LIMITS, '-i', file];

// On Windows this starts FFmpeg sealed off from the person's files and the network
// (engine/core/src/ffmpeg/sealed.rs).
const sealed = (ffmpeg) =>
  process.platform === 'win32' ? [path.join(path.dirname(enginePath()), 'oberon-reader.exe'), ffmpeg] : [ffmpeg];

// Starts FFmpeg on a media file, which can come from anyone. It isn't told the file's
// name but gets it opened, as `fd:`. `before` are the options for reading it and `after`
// says what to make of it, which goes to the process's stdout, or to the file `out`.
function startReading(ffmpeg, { before = [], file, after, out }) {
  const input = ['-protocol_whitelist', 'fd', ...LIMITS, '-i', 'fd:'];
  const [program, ...first] = sealed(ffmpeg);
  const opened = [fs.openSync(file, 'r')];
  try {
    if (out) opened.push(fs.openSync(out, 'w'));
    const quiet = ['-hide_banner', '-loglevel', 'error', '-nostdin'];
    return spawn(program, [...first, ...quiet, ...before, ...input, ...after, 'fd:'], {
      stdio: [opened[0], opened[1] ?? 'pipe', 'ignore'],
      windowsHide: true,
    });
  } finally {
    for (const fd of opened) fs.closeSync(fd);
  }
}

module.exports = { ffmpegPath, inputArgs, startReading, FORMATS };
