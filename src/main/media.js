'use strict';
// Media on disk: which files the app takes, and the Import dialog.
const { dialog } = require('electron');
const path = require('path');

// The files the app takes, by kind. The window asks for them through the preload.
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

async function pickMedia(win) {
  const res = await dialog.showOpenDialog(win, {
    title: 'Import media',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Media', extensions: MEDIA_EXT },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return res.canceled ? [] : res.filePaths;
}

module.exports = { pickMedia, kindOf, MEDIA_EXT };
