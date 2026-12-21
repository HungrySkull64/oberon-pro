'use strict';
// Media on disk: the Import dialog.
const { dialog } = require('electron');

const MEDIA_EXT = [
  'mp4',
  'mov',
  'm4v',
  'mkv',
  'webm',
  'avi',
  'wmv',
  'mts',
  'm2ts',
  'mpg',
  'mpeg',
  '3gp',
  'flv',
  'mp3',
  'wav',
  'flac',
  'ogg',
  'opus',
  'm4a',
  'aac',
  'aif',
  'aiff',
  'wma',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
];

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

module.exports = { pickMedia, MEDIA_EXT };
