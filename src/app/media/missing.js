'use strict';
// Media that was moved, renamed or deleted since the project was saved. Clips
// keep their place; the user points to the file and they work again.
const missingMedia = () => media.filter((m) => m.missing);

// Asks where a missing file is now, then looks in the same folder for the rest.
async function findMissing(m) {
  const others = missingMedia().filter((x) => x !== m);
  const found = await ob.project.findMedia(
    m.name,
    others.map((x) => x.name),
  );
  if (!found) return;
  if (ob.kindOf(found.file) !== m.kind) {
    setStatusHint(
      `${m.name} is ${{ video: 'a video', audio: 'sound', image: 'a picture' }[m.kind]}, so pick the same kind`,
    );
    return;
  }
  relink(m, found.file);
  for (const x of others) if (found.nearby[x.name]) relink(x, found.nearby[x.name]);
  const left = missingMedia().length;
  setStatusHint(left ? `Found. ${left} still missing` : 'Found everything');
  renderBin();
  timelineChanged();
}

function relink(m, path) {
  m.path = path;
  m.name = path.split(/[\\/]/).pop();
  m.missing = false;
  m.light = null;
  readMedia(m);
}

// Something couldn't be opened while editing. Notes which files are gone since the project was
// opened, and says so once.
let looksForGone = false;
async function lookForGone() {
  if (looksForGone) return;
  looksForGone = true;
  try {
    const known = media.filter((m) => !m.missing);
    const gone = await notThere(known, (m) => m.path);
    for (const m of await notThere(known, pictureFile)) m.light = null; // a lighter copy: back to the original
    for (const m of gone) m.missing = true;
    if (gone.length) {
      setStatusHint(goneText(gone.map((m) => m.name)));
      renderBin();
      renderClips();
    }
  } finally {
    looksForGone = false;
  }
}

async function notThere(items, fileOf) {
  const changed = await ob.prepared.changed(items.map((m) => fileOf(m)));
  return items.filter((m, i) => !changed[i]);
}

const goneText = ([name, ...more]) =>
  `${name}${more.length ? ` and ${more.length} more` : ''} can't be found, so ${more.length ? 'they stay' : 'it stays'} empty. Press Find… in Media to show where`;

// Perhaps it is back, as when a drive is plugged in again.
async function lookForBack() {
  const gone = missingMedia();
  if (!gone.length) return;
  const still = await notThere(gone, (m) => m.path);
  const back = gone.filter((m) => !still.includes(m));
  if (!back.length) return;
  for (const m of back) relink(m, m.path);
  setStatusHint(`Found ${back.length > 1 ? `${back.length} files` : back[0].name} again`);
  renderBin();
  timelineChanged();
}
window.addEventListener('focus', lookForBack);

function showMissing() {
  const n = missingMedia().length;
  $('bin-missing').hidden = !n;
  $('bin-missing').textContent = `${n} file${n > 1 ? 's' : ''} missing · Find…`;
}

$('bin-missing').addEventListener('click', () => findMissing(missingMedia()[0]));
