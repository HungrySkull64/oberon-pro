'use strict';
// Which files the app takes, by kind (no Electron here, so it can be tested on its
// own). The window asks through the preload.
const path = require('path');

const MEDIA_KINDS = {
  video: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'wmv', 'mts', 'm2ts', 'mpg', 'mpeg', '3gp', 'flv'],
  audio: ['mp3', 'wav', 'flac', 'ogg', 'opus', 'm4a', 'aac', 'aif', 'aiff', 'wma'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'],
};
const MEDIA_EXT = Object.values(MEDIA_KINDS).flat();

// 'video', 'audio' or 'image', from a file's ending; null for anything else.
function kindOf(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  return Object.keys(MEDIA_KINDS).find((kind) => MEDIA_KINDS[kind].includes(ext)) || null;
}

module.exports = { kindOf, MEDIA_EXT };
