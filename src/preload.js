'use strict';
// The bridge between the window and the app process. Only what is listed here
// is reachable from the page.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('wavecut', {
  engineInfo: () => ipcRenderer.invoke('engine:info'),
  pickMedia: () => ipcRenderer.invoke('media:pick'),
  // Dropped files carry no path in the page; Electron gives it here.
  pathForFile: (file) => webUtils.getPathForFile(file),
});
