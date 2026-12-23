'use strict';
// The Import dialog.
const { dialog } = require('electron');
const { MEDIA_EXT } = require('./media-kinds');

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

module.exports = { pickMedia };
