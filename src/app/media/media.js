'use strict';
// Bringing media in: importing files, reading what's in them, and small pictures
// for the list. The bin that shows them is in bin-view.js and bin-actions.js.
const media = []; // { path, name, kind, info, error, missing, peaks, folder, thumb, light }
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
    const kind = wc.kindOf(p);
    if (!kind || media.some((m) => m.path === p)) continue;
    const m = { path: p, name: p.split(/[\\/]/).pop(), kind, info: null, error: null, folder };
    media.push(m);
    readMedia(m);
  }
  renderBin();
}

// Reads what's in a file, then makes its small picture and waveform.
function readMedia(m) {
  wc.probe(m.path).then(
    (info) => {
      m.info = info;
      renderBin();
      makeThumb(m);
      makeLightCopies();
      // Waveform for anything with sound; the timeline redraws when it arrives.
      if (info.audio)
        wc.peaks(m.path, WAVE_PER_SECOND).then(
          (peaks) => {
            m.peaks = peaks;
            measureSequences();
            renderClips();
          },
          () => {},
        );
    },
    (e) => {
      m.error = e.message;
      renderBin();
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
  addMedia(await wc.pickMedia(), folder);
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
    const dir = await wc.listFolder(p);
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
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(f.data), size.w, size.h), 0, 0);
      m.thumb = c;
      renderBin();
    })
    .catch(() => {
      /* the plain icon stays */
    });
}

$('import').addEventListener('click', importMedia);
