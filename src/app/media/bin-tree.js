'use strict';
// The media bin's folders as plain data, with no page elements, so it can be
// tested on its own (test/bin-tree.test.js); bin-view.js draws it.
// A folder is { id, name, parent, open }; a media item's `folder` is the id of
// the folder it's in. null means the top level.

const KIND_FOLDERS = { video: 'Videos', image: 'Photos', audio: 'Audio' };

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

// Everything to show, top to bottom: sequences, then folders, then files in the
// order they came in. Closed folders hide what's inside.
function binRows(folders, items) {
  const rows = [];
  const add = (parent, depth) => {
    const here = items.filter((m) => (m.folder ?? null) === parent);
    for (const m of here) if (m.kind === 'sequence') rows.push({ item: m, depth });
    for (const f of folders.filter((x) => x.parent === parent).sort(byName)) {
      rows.push({ folder: f, depth, count: binInside(folders, items, f.id).length });
      if (f.open) add(f.id, depth + 1);
    }
    for (const m of here) if (m.kind !== 'sequence') rows.push({ item: m, depth });
  };
  add(null, 0);
  return rows;
}

// Is folder `id` inside (or the same as) folder `of`?
function binIsWithin(folders, id, of) {
  for (let f = folders.find((x) => x.id === id); f; f = folders.find((x) => x.id === f.parent))
    if (f.id === of) return true;
  return false;
}

// Every file in a folder and the folders inside it.
function binInside(folders, items, id) {
  return items.filter((m) => m.folder != null && binIsWithin(folders, m.folder, id));
}

// A name not yet used next to it: "Folder", "Folder 2", "Folder 3"...
function binFreeName(folders, parent, name, self) {
  const taken = new Set(folders.filter((f) => f.parent === parent && f !== self).map((f) => f.name.toLowerCase()));
  let n = name;
  for (let i = 2; taken.has(n.toLowerCase()); i++) n = `${name} ${i}`;
  return n;
}

function binAddFolder(folders, name, parent = null) {
  const f = {
    id: folders.reduce((m, x) => Math.max(m, x.id), 0) + 1,
    name: binFreeName(folders, parent, name),
    parent,
    open: true,
  };
  folders.push(f);
  return f;
}

// The folder with this name in `parent`, made if it isn't there.
function binFolderNamed(folders, name, parent = null) {
  return (
    folders.find((f) => f.parent === parent && f.name.toLowerCase() === name.toLowerCase()) ||
    binAddFolder(folders, name, parent)
  );
}

// Moves files and folders into a folder (null: the top level). A folder can't
// go inside itself.
function binMove(folders, things, into) {
  for (const x of things) {
    if (!folders.includes(x)) x.folder = into;
    else if (into === null || !binIsWithin(folders, into, x.id)) {
      if (x.parent !== into) x.name = binFreeName(folders, into, x.name, x);
      x.parent = into;
    }
  }
}

// Removes a folder but keeps what was in it, one level up.
function binDropFolder(folders, items, folder) {
  for (const m of items) if (m.folder === folder.id) m.folder = folder.parent;
  binMove(
    folders,
    folders.filter((f) => f.parent === folder.id),
    folder.parent,
  );
  folders.splice(folders.indexOf(folder), 1);
}

// Puts loose files into Videos, Photos and Audio. Filed ones stay put.
function binSortByKind(folders, items) {
  for (const m of items) if (m.folder == null) m.folder = binFolderNamed(folders, KIND_FOLDERS[m.kind]).id;
}
