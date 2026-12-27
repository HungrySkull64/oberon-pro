'use strict';
// The look files people have opened (lut.js), kept on this computer for every
// project. A project also carries the ones it uses, so it looks the same elsewhere.

const lutShelf = new Map(); // id -> look
const forgottenLuts = new Set(); // ids still on the shelf for clips and Undo, but not offered

const LUT_DB = 'looks';
const openLutDb = () =>
  new Promise((done, fail) => {
    const ask = indexedDB.open(LUT_DB, 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore(LUT_DB, { keyPath: 'id' });
    ask.onsuccess = () => done(ask.result);
    ask.onerror = () => fail(ask.error);
  });

// Runs one request on the kept looks and gives its answer.
async function askLutDb(mode, request) {
  const db = await openLutDb();
  try {
    return await new Promise((done, fail) => {
      const ask = request(db.transaction(LUT_DB, mode).objectStore(LUT_DB));
      ask.onsuccess = () => done(ask.result);
      ask.onerror = () => fail(ask.error);
    });
  } finally {
    db.close();
  }
}

// Puts a look on the shelf, and with `keep` on this computer too.
function shelveLut(lut, keep) {
  forgottenLuts.delete(lut.id);
  if (lutShelf.has(lut.id) && !keep) return;
  lutShelf.set(lut.id, lut);
  if (keep) askLutDb('readwrite', (store) => store.put(lut)).catch(() => setStatusHint(`Couldn't keep ${lut.name}`));
}

// Takes a look off this computer. Clips that use it, or get it back with Undo, still
// have it while the app is open.
function forgetLut(id) {
  askLutDb('readwrite', (store) => store.delete(id)).catch(() => {});
  forgottenLuts.add(id);
}

askLutDb('readonly', (store) => store.getAll())
  .then((all) => {
    for (const lut of all.filter(isLut)) shelveLut(lut);
    lookChanged();
    renderLooks();
  })
  .catch(() => {}); // nothing kept, or not allowed to: start with none

// The looks to pick from, by name. `now` is the one in use.
const offeredLuts = (now) =>
  [...lutShelf.values()]
    .filter((l) => l.id === now || !forgottenLuts.has(l.id))
    .sort((a, b) => a.name.localeCompare(b.name));

// Asks for .cube files, or null if none was picked. Gives the first look.
// `folder`: all of a folder's instead, each remembering the folder it was in.
function pickLutFiles(folder) {
  return new Promise((done) => {
    const input = make('input');
    input.type = 'file';
    if (folder) input.webkitdirectory = true;
    else Object.assign(input, { accept: '.cube', multiple: true });
    input.addEventListener('cancel', () => done(null));
    input.addEventListener('change', async () => done(await shelveFiles([...input.files])));
    input.click();
  });
}

const LUT_FILE_MOST = 256e6; // bytes; the largest looks take some 60 million

async function shelveFiles(files) {
  let first = null;
  const looks = files.filter((f) => /\.cube$/i.test(f.name));
  if (!looks.length) setStatusHint('There are no .cube files there');
  for (const file of looks) {
    try {
      const folder = file.webkitRelativePath.split('/').at(-2);
      if (file.size > LUT_FILE_MOST) throw new Error('This file is too large for a look.');
      const lut = await readCube(new Uint8Array(await file.arrayBuffer()), file.name.replace(/\.cube$/i, ''));
      if (folder) lut.folder = folder;
      shelveLut(lut, true);
      first ||= lut;
    } catch (e) {
      setStatusHint(`${file.name}: ${e.message}`);
    }
  }
  return first;
}

// The control that picks a look, in the Adjust panel (see fx/controls.js).
function lutControl(p, get, edit) {
  const b = make('button', 'fx-choice fx-lut');
  const put = (id) => {
    edit.change(id);
    edit.finish();
  };
  const open = async () => {
    const lut = await pickLutFiles();
    if (!lut) return;
    put(lut.id);
    renderLooks();
  };
  b.addEventListener('click', () => {
    const now = get();
    const looks = offeredLuts(now);
    if (!looks.length) {
      open();
      return;
    }
    const items = looks.map((l) => ({ label: l.name, checked: l.id === now, action: () => put(l.id) }));
    items.push({ line: true }, { label: 'Open a .cube file…', action: open });
    if (lutShelf.has(now) && !forgottenLuts.has(now)) {
      const { name } = lutShelf.get(now);
      items.push({ label: `Forget "${name}"`, action: () => forgetAndClear(now, put) });
    }
    const r = b.getBoundingClientRect();
    openMenu(r.left, r.bottom + 2, items);
  });
  const show = () => {
    const lut = lutShelf.get(get());
    b.textContent = lut ? lut.name : get() ? 'This look is missing' : 'Open a .cube file…';
    sayAs(b, `${p.label}: ${b.textContent}`);
  };
  return { parts: [b], show };
}

function forgetAndClear(id, put) {
  put('');
  forgetLut(id);
  renderLooks();
}
