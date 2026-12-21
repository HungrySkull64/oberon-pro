'use strict';
// Where the FFmpeg program is. In order: WAVECUT_FFMPEG, the copy that ships
// with the app (resources/ffmpeg), the one `npm run ffmpeg` downloads
// (build/ffmpeg), then whatever is on the PATH.
const fs = require('fs');
const path = require('path');

const EXE = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';

function ffmpegPath() {
  const candidates = [
    process.env.WAVECUT_FFMPEG,
    process.resourcesPath && path.join(process.resourcesPath, 'ffmpeg', EXE),
    path.join(__dirname, '..', '..', 'build', 'ffmpeg', EXE),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || 'ffmpeg';
}

module.exports = { ffmpegPath };
