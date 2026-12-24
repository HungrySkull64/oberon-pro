'use strict';
// Where an export goes, in the Export window: the file's name and its folder.
// The folder is remembered for next time.
const FOLDER_KEY = 'export-folder';
const exportTo = { folder: localStorage.getItem(FOLDER_KEY), asked: 0 };

const wantedFile = () => ({
  folder: exportTo.folder,
  name: $('ex-name').value,
  ext: EXPORT_FORMATS[exp.set.format].ext,
});

// Shows the folder, and what the file will be called if the name is in use.
async function renderExportPlace() {
  const wanted = wantedFile();
  $('ex-ext').textContent = `.${wanted.ext}`;
  const asked = ++exportTo.asked;
  const place = await ob.exportPlace(wanted);
  if (asked !== exportTo.asked) return; // typed on since
  exportTo.folder = place.folder; // the Videos folder, if the picked one is gone
  $('ex-folder').textContent = place.folder;
  $('ex-folder').title = place.folder;
  $('ex-taken').hidden = !place.taken;
  $('ex-taken').textContent = `${place.taken} is already there, so this one will be ${place.file}.`;
}

async function pickExportFolder() {
  const folder = await ob.askExportFolder(exportTo.folder);
  if (!folder) return;
  exportTo.folder = folder;
  localStorage.setItem(FOLDER_KEY, folder);
  await renderExportPlace();
}

$('ex-name').addEventListener('input', renderExportPlace);
$('ex-pick').addEventListener('click', pickExportFolder);
