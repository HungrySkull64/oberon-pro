'use strict';
// The bridge between the window and the engine. The engine runs right here, in
// the window's own process, so frames reach the screen without a trip through
// the app process. Only what is listed here is reachable from the page.
const fs = require('fs');
const os = require('os');
const { contextBridge, ipcRenderer, webFrame, webUtils } = require('electron');
const { engine, loadError } = require('./main/engine');
const { ffmpegPath } = require('./main/ffmpeg');
const { listFolder } = require('./main/folders');
const { kindOf } = require('./main/media-kinds');
const { packedEngine } = require('./main/packed-engine');
const { openPictures } = require('./main/film-file');
const { soundEngine } = require('./main/sound-engine');
const { openVoiceFile } = require('./main/voice-file');

// Is this the hidden window that exports while the person edits (main/export-helper.js)?
const isHelper = process.argv.includes('--export-helper');
if (isHelper) {
  // The editor goes first. The FFmpegs started here follow along.
  try {
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // Not allowed on this computer: they share it evenly.
  }
}

const ffmpeg = ffmpegPath();
const need = () => {
  if (!engine) throw new Error(`Engine not loaded: run "npm run engine" (${loadError && loadError.message})`);
  return engine;
};

// Pictures with more than 8 bits a color (app/core/helpers.js).
const DEEP_PIXELS = { pixelFormat: 'rgba-float16' };

// The files of the export under way, from the app process: the only ones the page can
// have written here.
let exportFiles = {};
const exportFile = (kind, file) => {
  if (!file || file !== exportFiles[kind]) throw new Error('This file is not part of an export');
  return file;
};

// A film being recorded: H.264 pictures of `size` ({ w, h, fps }), and its sound if sound() is asked for.
async function startFilm(kind, size) {
  const { raw, sound } = await ipcRenderer.invoke('film:start', kind);
  const pictures = openPictures(raw, size);
  let voice = null;
  const close = () => {
    pictures.close();
    voice?.close();
  };
  return {
    write: (picture) => pictures.write(picture),
    sound: (rate) => {
      voice = openVoiceFile(sound, rate);
      return { write: (s) => voice.write(s) };
    },
    // Gives the finished file's path.
    finish: () => {
      close();
      return ipcRenderer.invoke('film:finish', raw);
    },
    discard: () => {
      close();
      return ipcRenderer.invoke('film:discard', raw);
    },
  };
}

// The engine's exporter, as the page gets it.
function openExporter(opts) {
  const x = new (need().Exporter)({ ...opts, ffmpeg });
  const pixels = opts.deep ? DEEP_PIXELS : undefined;
  return {
    // Reads the canvas right away; the promise settles once the frame is written.
    writeCanvas: (canvas) => {
      const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height, pixels).data;
      return x.write(new Uint8Array(px.buffer));
    },
    finish: () => x.finish(),
    cancel: () => x.cancel(),
  };
}

// The files for prepared parts the app process gave, which the page can have written.
const preparedFiles = new Set();

contextBridge.exposeInMainWorld('oberon', {
  // The app's version (package.json), shown in the title and status bar.
  appVersion: require('../package.json').version,
  // Whether the app is open for the first time ever (src/main/first-time.js).
  firstTime: () => ipcRenderer.invoke('app:first-time'),
  // Everything in the window, `times` as big as normal.
  setTextSize: (times) => webFrame.setZoomFactor(times),
  engineInfo: () => (engine ? { ...engine.engineInfo(), ffmpeg } : { error: String(loadError && loadError.message) }),
  probe: (file) => need().probe(ffmpeg, file),
  peaks: (file, perSecond) => need().peaks(ffmpeg, file, perSecond),
  // The shape of a sound, each side by itself (engine/core/src/waveform.rs).
  soundSides: (file, stereo, perSecond) => need().soundSides(ffmpeg, file, stereo, perSecond),
  beats: (file) => need().beats(ffmpeg, file),
  // How the camera moved in a video, a few frames at a time (engine/core/src/motion.rs).
  findMotion: (opts) => {
    const finder = new (need().MotionFinder)({ ...opts, ffmpeg });
    return { next: (count) => finder.next(count) };
  },
  // How far recordings of the same moment are out of step (engine/core/src/line_up.rs).
  lineUp: (layers, perSecond) => need().lineUp(layers, perSecond),
  stepInSound: (x, y, rate, reach) => need().stepInSound(x, y, rate, reach),
  // How each picture moves without the shaking (engine/core/src/steady.rs).
  steadyMotion: (motion, wish) => need().steadyMotion(motion, wish),
  // The Color Wheels that balance pictures, or match them to others (engine/core/src/grade.rs).
  setWheels: (pictures, like) => need().setWheels(pictures, like),
  // Who is talking when (engine/core/src/talk/).
  readTalk: (layers, perSecond) => need().readTalk(layers, perSecond),
  loudRuns: (peaks, perSecond, from, to, join) => need().loudRuns(peaks, perSecond, from, to, join),
  // Sound effects, and what is wrong with a recording (engine/core/src/sound/).
  openEffects: () => soundEngine(need()).openEffects(),
  openMixer: (keep) => soundEngine(need(), ffmpeg).openMixer(keep),
  openEars: (withPeak) => soundEngine(need()).openEars(withPeak),
  pitchPowers: (s) => need().pitchPowers(s),
  checkSound: (pieces) => need().checkSound(pieces),
  // Sound at another speed with its own pitch (engine/core/src/sound/stretch.rs).
  stretch: (heard, first, next, goals) => need().stretch(heard, first, next, goals),
  // The words said in a file, read on this computer: [{ text, from, to }] in seconds.
  readWords: (file) => ipcRenderer.invoke('words:read', file),
  stopWords: () => ipcRenderer.send('words:stop'),
  onWordsProgress: (fn) => ipcRenderer.on('words:progress', (e, seconds) => fn(seconds)),
  // What projects have packed: outlines of a followed subject, and looks.
  ...packedEngine(engine),
  // Finding a subject in a video and following it, on this computer (main/subject/).
  subject: {
    open: (video) => ipcRenderer.invoke('subject:open', video),
    pick: (frame, things) => ipcRenderer.invoke('subject:pick', frame, things),
    follow: (way) => ipcRenderer.invoke('subject:follow', way),
    onFollowed: (fn) => ipcRenderer.on('subject:followed', (e, news) => fn(news)),
    watch: (what) => ipcRenderer.invoke('subject:watch', what),
    onWatched: (fn) => ipcRenderer.on('subject:watched', (e, looks) => fn(looks)),
    stop: () => ipcRenderer.send('subject:stop'),
    close: () => ipcRenderer.send('subject:close'),
  },
  // Lighter copies of heavy videos (src/main/light-copies.js).
  lightCopy: {
    make: (file, video) => ipcRenderer.invoke('light-copy:make', file, video),
    stop: () => ipcRenderer.send('light-copy:stop'),
    onProgress: (fn) => ipcRenderer.on('light-copy:progress', (e, file, made) => fn(file, made)),
    bytes: () => ipcRenderer.invoke('light-copy:bytes'),
    delete: () => ipcRenderer.invoke('light-copy:delete'),
  },
  // Heavy parts of the edit made ready to play (src/main/prepared.js).
  prepared: {
    // A new file for one, or null when the disk is nearly full.
    newFile: async () => {
      const file = await ipcRenderer.invoke('prepared:new-file');
      if (file) preparedFiles.add(file);
      return file;
    },
    write: (opts) => {
      if (!preparedFiles.has(opts.output)) throw new Error('This file is not for a prepared part');
      return openExporter({ ...opts, format: 'prepared', quality: 'high', audioRate: 48000 });
    },
    bytes: (file) => ipcRenderer.invoke('prepared:bytes', file),
    delete: (files) => ipcRenderer.invoke('prepared:delete', files),
    deleteAll: () => ipcRenderer.invoke('prepared:delete-all'),
    // When each of these files last changed.
    changed: (files) => ipcRenderer.invoke('prepared:changed', files),
  },
  // JPEGs of a clip, for scrubbing: a stretch of it, or single ones from all over.
  strip: (opts, first, count) => need().strip({ ...opts, ffmpeg }, first, count),
  overview: (opts, at, run) => need().overview({ ...opts, ffmpeg }, at, run),
  // A player for one clip. Methods only: the page never touches the engine object.
  createPlayer: (opts) => {
    const { Player } = need();
    const p = new Player({ ...opts, ffmpeg });
    // Exact frames get their own engine player: one is locked while it decodes
    // a frame, and play or stop on it would fail until that's done.
    let still = null;
    let picture = null; // reused for every frame drawFrameAt puts on a canvas
    return {
      // `back`: pictures from t backwards, to be asked for with falling times.
      start: (t, back) => (back ? p.startBack(t) : p.start(t)),
      // Pictures for these media times, also between two frames (engine/core/src/between.rs).
      startSmooth: (times) => p.startSmooth(times),
      stop: () => p.stop(),
      frameAt: (t) => p.frameAt(t),
      frameReady: (t) => p.frameReady(t),
      // From when on the file had no more pictures (seconds), once that was reached.
      pictureEnd: () => p.pictureEnd(),
      // Puts the picture for time t straight onto a canvas the player's size;
      // false when there is no new one. Much faster than handing big frames to
      // the page.
      drawFrameAt: (t, canvas) => {
        picture ||= new ImageData(opts.width, opts.height, opts.deep ? DEEP_PIXELS : undefined);
        if (!p.copyFrameAt(t, new Uint8Array(picture.data.buffer))) return false;
        canvas.getContext('2d').putImageData(picture, 0, 0);
        return true;
      },
      videoReady: () => p.videoReady(),
      readAudio: (max) => p.readAudio(max),
      ended: () => p.ended(),
      exactFrame: (i) => {
        still = still || new Player({ ...opts, ffmpeg });
        return still.exactFrame(i);
      },
      // The same for a time, drawn from two frames if it lies between them.
      exactMoment: (t) => {
        still = still || new Player({ ...opts, ffmpeg });
        return still.exactMoment(t);
      },
      // The exact frame asked for last is no longer wanted: it comes back as null.
      dropExactFrame: () => still && still.dropExactFrame(),
    };
  },
  // Export: the mixed sound goes to a temporary file, the pictures to the engine.
  createSoundFile: (file) => {
    const fd = fs.openSync(exportFile('sound', file), 'w');
    return {
      write: (s) => {
        fs.writeFileSync(fd, new Uint8Array(s.buffer, s.byteOffset, s.byteLength));
      },
      close: () => fs.closeSync(fd),
    };
  },
  // Recording (main/recordings.js). Asks for the microphone where that is needed.
  micAllowed: () => ipcRenderer.invoke('voice:allowed'),
  newVoiceFile: async (rate) => {
    const file = await ipcRenderer.invoke('voice:new-file');
    const out = openVoiceFile(file, rate);
    return { path: file, write: (s) => out.write(s), close: () => out.close(), discard: () => out.discard() };
  },
  film: {
    allowed: () => ipcRenderer.invoke('film:allowed'),
    screens: () => ipcRenderer.invoke('film:screens'),
    // The screen getDisplayMedia() gives next.
    pickScreen: (id) => ipcRenderer.invoke('film:pick-screen', id),
    start: startFilm,
    // Films a crash cut short, made whole: their files.
    rescue: () => ipcRenderer.invoke('film:rescue'),
  },
  // The graphics card that can make this export, or "processor".
  pickEncoder: (opts) => need().pickEncoder({ ...opts, ffmpeg }, `${exportFile('sound', exportFiles.sound)}.mp4`),
  createExporter: (opts) => {
    exportFile('part', opts.output);
    return openExporter(opts);
  },
  exportPlace: (wanted) => ipcRenderer.invoke('export:place', wanted),
  askExportFolder: (current) => ipcRenderer.invoke('export:ask-folder', current),
  beginExport: async (wanted, sources) => {
    exportFiles = await ipcRenderer.invoke('export:begin', wanted, sources);
    return exportFiles;
  },
  endExport: (ok) => ipcRenderer.invoke('export:end', ok),
  // Exporting in a hidden window (main/export-helper.js). The editor starts and stops it and
  // hears how it goes; the hidden window takes the order and tells.
  background: {
    isHelper,
    start: (order) => ipcRenderer.invoke('background:start', order),
    stop: () => ipcRenderer.send('background:stop'),
    onNews: (fn) => ipcRenderer.on('background:news', (e, news) => fn(news)),
    order: () => ipcRenderer.invoke('background:order'),
    tell: (news) => ipcRenderer.send('background:tell', news),
  },
  // Timing the app (src/main/speed-check.js): test videos, and a file to export to.
  speedCheck: {
    begin: async () => {
      const files = await ipcRenderer.invoke('speed-check:begin');
      exportFiles = files || {};
      return files;
    },
    end: () => ipcRenderer.invoke('speed-check:end'),
    copy: (text) => ipcRenderer.invoke('speed-check:copy', text),
  },
  exportProgress: (p) => ipcRenderer.send('export:progress', p),
  onExportStop: (fn) => ipcRenderer.on('export:stop', () => fn()),
  showExport: () => ipcRenderer.send('export:show'),
  playExport: () => ipcRenderer.send('export:play'),
  collect: {
    plan: (media) => ipcRenderer.invoke('collect:plan', media),
    askWhere: () => ipcRenderer.invoke('collect:ask-where'),
    start: (dir, name, data) => ipcRenderer.invoke('collect:start', dir, name, data),
    stop: () => ipcRenderer.invoke('collect:stop'),
    show: () => ipcRenderer.send('collect:show'),
    onProgress: (fn) => ipcRenderer.on('collect:progress', (e, p, what) => fn(p, what)),
  },
  // Opening projects with a double-click: true, false, or null where it can't be done.
  opensByDoubleClick: () => ipcRenderer.invoke('file-type:get'),
  setOpensByDoubleClick: (on) => ipcRenderer.invoke('file-type:set', on),
  project: {
    askOpen: () => ipcRenderer.invoke('project:ask-open'),
    askSave: (file, name) => ipcRenderer.invoke('project:ask-save', file, name),
    askUnsaved: (name) => ipcRenderer.invoke('project:ask-unsaved', name),
    askDelete: (name) => ipcRenderer.invoke('project:ask-delete', name),
    findMedia: (name, others) => ipcRenderer.invoke('project:find-media', name, others),
    problem: (message, detail) => ipcRenderer.invoke('project:problem', message, detail),
    read: (file) => ipcRenderer.invoke('project:read', file),
    write: (file, data) => ipcRenderer.invoke('project:write', file, data),
    recent: () => ipcRenderer.invoke('project:recent'),
    backup: (copy) => ipcRenderer.invoke('project:backup', copy),
    recover: () => ipcRenderer.invoke('project:recover'),
    startFile: () => ipcRenderer.invoke('project:start-file'),
    onOpen: (fn) => ipcRenderer.on('project:open', (e, file) => fn(file)),
    onClosing: (fn) =>
      ipcRenderer.on('project:closing', () => {
        ipcRenderer.send('project:heard');
        fn();
      }),
    leave: () => ipcRenderer.send('project:leave'),
  },
  // The Driftwave player, if it is open and the link is on (src/main/driftwave.js).
  driftwave: {
    turn: (on) => ipcRenderer.invoke('driftwave:turn', on),
    play: (file, at) => ipcRenderer.invoke('driftwave:play', file, at),
    take: () => ipcRenderer.invoke('driftwave:take'),
    onStatus: (fn) => ipcRenderer.on('driftwave:status', (e, status) => fn(status)),
  },
  savePicture: (png, name) => ipcRenderer.invoke('picture:save', png, name),
  // Gives the saved file's name, or null.
  saveCaptions: (text, name) => ipcRenderer.invoke('captions:save', text, name),
  // The same, for a grade as a .cube file.
  saveLook: (text, name) => ipcRenderer.invoke('look:save', text, name),
  copyPicture: (png) => ipcRenderer.invoke('picture:copy', png),
  pickMedia: () => ipcRenderer.invoke('media:pick'),
  // What's in a dropped folder, or null if it's a file.
  listFolder: (dir) => listFolder(dir, (name) => kindOf(name) !== null),
  // 'video', 'audio', 'image' or null, from a file's name.
  kindOf,
  // Dropped files carry no path in the page; Electron gives it here.
  pathForFile: (file) => webUtils.getPathForFile(file),
});
