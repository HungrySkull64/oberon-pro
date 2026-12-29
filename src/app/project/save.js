'use strict';
// The project that is open: saving it, opening another, starting a new one, and
// making sure no work is lost on the way. The app process does the dialogs and
// the files (src/main/project.js).
const UNTITLED = 'Untitled project';
const BACKUP_EVERY = 10000; // ms between safety copies while there is unsaved work
const OLD_COPY = 'old'; // stands for work in a safety copy that isn't the work of now

const work = {
  file: null, // where it is saved, or null
  name: UNTITLED,
  saved: '', // the work as last saved (see projectWork)
  changed: false,
  busy: false, // a dialog is open, or a file is being read or written
  blank: null, // the data of an empty project
  backup: { of: '', at: 0 }, // the work in the safety copy, and when it was made
  unsafe: false, // it can't be written
};

// ---------- Keeping track ----------

function setWork(file, name, saved) {
  Object.assign(work, { file, name, saved });
  checkWork();
}

// Compares the work with what was saved, and shows whether there is any to save.
function checkWork() {
  const data = packWork();
  const now = projectWork(data);
  const empty = !work.file && !data.media.length && !data.folders.length && !data.clips?.length && !data.sequences;
  work.changed = !empty && now !== work.saved;
  showWork();
  return { data, now };
}

// Every second: note changes, and keep a safety copy in case the app or the
// computer stops. The copy goes once the work is saved.
function watchWork() {
  if (work.busy) return;
  const { data, now } = checkWork();
  const b = work.backup;
  if (work.changed && b.of !== now && performance.now() - b.at > BACKUP_EVERY) {
    keepBackup(now, { file: work.file, name: work.name, data });
  } else if (!work.changed) dropBackup();
}

// Tries again every time if it can't be written, but says so once.
async function keepBackup(now, copy) {
  const b = { of: now, at: performance.now() };
  work.backup = b;
  try {
    await ob.project.backup(copy);
    work.unsafe = false;
  } catch {
    b.of = OLD_COPY; // there may be one from before
    if (!work.unsafe) setStatusHint("The safety copy can't be written. Is the disk full? Save your project to be sure");
    work.unsafe = true;
  }
}

function dropBackup() {
  if (!work.backup.of) return;
  work.backup = { of: '', at: 0 };
  ob.project.backup(null).catch(() => {});
}

// ---------- Saving ----------

// Runs one thing at a time, and says so if it goes wrong.
async function withWork(title, job) {
  if (work.busy) return false;
  work.busy = true;
  try {
    return await job();
  } catch (e) {
    // Electron puts its own words in front of errors from the app process.
    await ob.project.problem(title, errorText(e));
    return false;
  } finally {
    work.busy = false;
  }
}

// Saves to its file, asking for one if it has none (or with `elsewhere`).
// Returns false if the user backed out.
async function writeWork(elsewhere) {
  document.activeElement?.blur(); // a value still being typed counts
  const file = work.file && !elsewhere ? work.file : await ob.project.askSave(work.file, work.name);
  if (!file) return false;
  const data = packWork();
  const { name } = await ob.project.write(file, data);
  setWork(file, name, projectWork(data));
  if (!work.changed) dropBackup();
  setStatusHint(`Saved ${name}`);
  return true;
}

const saveProject = (elsewhere = false) => withWork("Couldn't save the project", () => writeWork(elsewhere));

// Before the work goes away: offers to save it. False means stay.
async function mayLeave() {
  checkWork();
  if (work.changed) {
    const answer = await ob.project.askUnsaved(work.name);
    if (answer === 'cancel') return false;
    if (answer === 'save' && !(await writeWork(false))) return false;
  }
  dropBackup();
  return true;
}

// ---------- Opening ----------

// Returns false if the user would rather keep what is open.
function newProject() {
  return withWork("Couldn't start a new project", async () => {
    if (!(await mayLeave())) return false;
    loadWork(work.blank);
    setWork(null, UNTITLED, projectWork(packWork()));
    closeStartPage();
    return true;
  });
}

// Opens a file, or asks which.
function openProject(file) {
  if (!$('export').hidden || !$('collect').hidden) return false; // not while exporting or copying this one
  return withWork("Couldn't open the project", async () => {
    const path = file || (await ob.project.askOpen());
    if (!path) return;
    const found = await ob.project.read(path);
    if (!found) return; // it needs a computer the user doesn't know
    const { name, data } = found;
    unpackProject(data, KNOWN_PARTS); // a file that can't be opened shouldn't cost a question first
    if (!(await mayLeave())) return;
    const { lost } = loadWork(data);
    setWork(path, name, projectWork(packWork()));
    closeStartPage();
    setStatusHint(
      lost ? `Opened ${name}, but ${lost} damaged clip${lost > 1 ? 's' : ''} had to be left out` : `Opened ${name}`,
    );
  });
}

// ---------- Starting and closing ----------

// Runs once, last: brings back work from before a crash, or opens the project
// the app was started with. If there is neither, the start page asks what to do.
async function startWork() {
  work.blank = packWork();
  setWork(null, UNTITLED, projectWork(work.blank));
  await withWork("Couldn't bring back your work", async () => {
    const lost = await ob.project.recover();
    if (!lost) return;
    loadWork(lost.data);
    setWork(lost.file, lost.name, '');
    work.backup = { of: OLD_COPY, at: performance.now() }; // goes once this is saved
    setStatusHint('Your unsaved work is back. Save it to keep it.');
  });
  const file = await ob.project.startFile();
  if (file && !work.changed) await openProject(file);
  tour.due = await ob.firstTime();
  if (work.file || work.changed) closeStartPage();
  else openStartPage(false);
  setInterval(watchWork, 1000);
}

ob.project.onOpen(openProject);
ob.project.onClosing(async () => {
  if (await withWork("Couldn't save the project", mayLeave)) ob.project.leave();
});
