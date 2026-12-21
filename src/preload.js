'use strict';
// The bridge between the window and the engine. The engine runs right here, in
// the window's own process, so frames reach the screen without a trip through
// the app process. Only what is listed here is reachable from the page.
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const { engine, loadError } = require('./main/engine');
const { ffmpegPath } = require('./main/ffmpeg');

const ffmpeg = ffmpegPath();
const need = () => {
  if (!engine) throw new Error(`Engine not loaded: run "npm run engine" (${loadError && loadError.message})`);
  return engine;
};

contextBridge.exposeInMainWorld('wavecut', {
  engineInfo: () => (engine ? { ...engine.engineInfo(), ffmpeg } : { error: String(loadError && loadError.message) }),
  probe: (file) => need().probe(ffmpeg, file),
  peaks: (file, perSecond) => need().peaks(ffmpeg, file, perSecond),
  // A player for one clip. Methods only: the page never touches the engine object.
  createPlayer: (opts) => {
    const p = new (need().Player)({ ...opts, ffmpeg });
    return {
      start: (t) => p.start(t),
      stop: () => p.stop(),
      frameAt: (t) => p.frameAt(t),
      videoReady: () => p.videoReady(),
      readAudio: (max) => p.readAudio(max),
      ended: () => p.ended(),
      exactFrame: (i) => p.exactFrame(i),
    };
  },
  pickMedia: () => ipcRenderer.invoke('media:pick'),
  // Dropped files carry no path in the page; Electron gives it here.
  pathForFile: (file) => webUtils.getPathForFile(file),
});
