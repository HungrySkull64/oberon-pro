'use strict';
// Bringing media in: importing files, reading what's in them, and small pictures
// for the list. The bin that shows them is in bin-view.js and bin-actions.js.
const media = []; // { path, name, kind, info, error, missing, peaks, folder, thumb, light, sound }
const binFolders = [];

const bin = {
  picked: new Set(), // the media items and folders selected
  last: null, // where a Shift+click range starts
  renaming: null,
  dragging: null, // what is being dragged, while a drag from the bin is on
};

const isFolder = (x) => binFolders.includes(x);
// Everything the bin lists. A single sequence is simply the timeline, so it isn't there.
const binItems = () => (sequences.length > 1 ? [...sequences, ...media] : media);

// ---------- Importing ----------

function addMedia(paths, folder = null) {
  for (const p of paths) {
    const kind = ob.kindOf(p);
    if (!kind || media.some((m) => m.path === p)) continue;
    const m = { path: p, name: p.split(/[\\/]/).pop(), kind, info: null, error: null, folder };
    media.push(m);
    readMedia(m);
  }
  renderBin();
}

// Shows the waveforms that arrived. A big project has hundreds, and showing each by itself
// would keep the window busy.
const showWaves = atMostEvery(250, () => renderClips());

// Reads what's in a file, then makes its small picture and waveform.
function readMedia(m) {
  m.sound = undefined; // read when it is first in sight (timeline/waves.js)
  ob.probe(m.path).then(
    (info) => {
      m.info = info;
      renderBinRow(m);
      makeThumb(m);
      makeLightCopies();
      // Waveform for anything with sound; the timeline redraws when it arrives.
      if (info.audio)
        ob.peaks(m.path, WAVE_PER_SECOND).then(
          (peaks) => {
            m.peaks = peaks;
            measureSequences();
            showWaves();
          },
          () => {},
        );
    },
    (e) => {
      m.error = e.message;
      renderBinRow(m);
    },
  );
}

// Where new imports go: the one folder that's selected, or the top level.
function importFolder() {
  const [x] = bin.picked;
  return bin.picked.size === 1 && isFolder(x) ? x.id : null;
}

async function importMedia() {
  const folder = importFolder();
  addMedia(await ob.pickMedia(), folder);
}

// Files and folders dropped from the computer. A dropped folder becomes a bin
// folder, with its own folders inside.
async function dropIntoBin(paths, target) {
  const into = dropFolderAt(target);
  const add = (dir, parent) => {
    const f = binFolderNamed(binFolders, dir.name, parent);
    for (const d of dir.folders) add(d, f.id);
    addMedia(dir.files, f.id);
  };
  const files = [];
  for (const p of paths) {
    const dir = await ob.listFolder(p);
    if (!dir) files.push(p);
    else if (dir.files.length || dir.folders.length) add(dir, into);
    else setStatusHint(`No video, photos or audio in "${dir.name}"`);
  }
  addMedia(files, into);
}

// ---------- Thumbnails ----------

// Small pictures for the list, made one at a time so importing stays quick.
let thumbQueue = Promise.resolve();

function makeThumb(m) {
  const v = m.info.video;
  if (!v || m.kind === 'audio') return;
  thumbQueue = thumbQueue
    .then(async () => {
      if (!media.includes(m)) return;
      const s = Math.min(80 / v.width, 48 / v.height);
      const even = (n) => Math.max(2, Math.round((n * s) / 2) * 2);
      const size = { w: even(v.width), h: even(v.height) };
      // A little way in, as many clips start on black.
      const at = m.kind === 'image' ? 0 : Math.floor(Math.min(1, (m.info.duration || 0) / 4) * mediaFps(m));
      const f = await makePlayer(m, size, { audio: false }).exactFrame(at);
      if (!f) return;
      const c = make('canvas');
      c.width = size.w;
      c.height = size.h;
      putPixels(c.getContext('2d'), f);
      m.thumb = c;
      renderBinRow(m);
    })
    .catch(() => {
      /* the plain icon stays */
    });
}

$('import').addEventListener('click', importMedia);
