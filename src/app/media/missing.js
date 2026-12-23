'use strict';
// Media that was moved, renamed or deleted since the project was saved. Clips
// keep their place; the user points to the file and they work again.
const missingMedia = () => media.filter((m) => m.missing);

// Asks where a missing file is now, then looks in the same folder for the rest.
async function findMissing(m) {
  const others = missingMedia().filter((x) => x !== m);
  const found = await wc.project.findMedia(
    m.name,
    others.map((x) => x.name),
  );
  if (!found) return;
  if (wc.kindOf(found.file) !== m.kind) {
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

function showMissing() {
  const n = missingMedia().length;
  $('bin-missing').hidden = !n;
  $('bin-missing').textContent = `${n} file${n > 1 ? 's' : ''} missing · Find…`;
}

$('bin-missing').addEventListener('click', () => findMissing(missingMedia()[0]));
