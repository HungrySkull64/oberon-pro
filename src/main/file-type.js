'use strict';
// Opening projects with a double-click in Windows: .oberon files, and .wavecut ones
// from when the app was called WaveCut Pro. The install wizard
// turns this on (scripts/installer/shortcuts.nsh). For the app from the zip it is
// off until the user turns it on in the project menu. It writes a few entries in
// the registry for this Windows user only (no administrator needed), and turning
// it off takes them all out again.
const { execFile } = require('child_process');
const path = require('path');

const CLASSES = 'HKCU\\Software\\Classes';
const ENDINGS = ['.oberon', '.wavecut'].map((ending) => `${CLASSES}\\${ending}`);
const TYPE = 'OberonPro.Project';
const TYPE_KEY = `${CLASSES}\\${TYPE}`;
const COMMAND_KEY = `${TYPE_KEY}\\shell\\open\\command`;
const OLD_TYPE_KEY = `${CLASSES}\\WaveCutPro.Project`;
const OLD_COMMAND_KEY = `${OLD_TYPE_KEY}\\shell\\open\\command`;
// There when the wizard installed the app for everyone, which one user can't undo.
const EVERYONE_KEY = COMMAND_KEY.replace('HKCU', 'HKLM');

const commandFor = (exe) => `"${exe}" "%1"`;

// With its full path: by its name alone, a reg.exe put beside a project that is
// double-clicked would be started instead of Windows' own.
const REG = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');

function reg(...args) {
  return new Promise((resolve, reject) => {
    execFile(REG, args, { windowsHide: true }, (e, out, err) =>
      e ? reject(new Error(`Windows didn't allow it. ${err.trim()}`)) : resolve(out),
    );
  });
}

// A key's main value, or null if the key isn't there. reg.exe prints
// "    (Default)    REG_SZ    value", with "(Default)" in Windows' own language.
async function readKey(key) {
  try {
    const found = /\sREG_SZ\s+(.*?)\r?\n/.exec(await reg('query', key, '/ve'));
    return found ? found[1] : null;
  } catch {
    return null;
  }
}

const writeKey = (key, value) => reg('add', key, '/ve', '/t', 'REG_SZ', '/d', value, '/f');
const isOnForEveryone = async () => (await readKey(EVERYONE_KEY)) !== null;
const isOn = async () => (await readKey(COMMAND_KEY)) !== null;

async function turnOn(exe) {
  await writeKey(TYPE_KEY, 'Oberon Pro project');
  await writeKey(`${TYPE_KEY}\\DefaultIcon`, `"${exe}",0`);
  await writeKey(COMMAND_KEY, commandFor(exe));
  for (const ending of ENDINGS) await writeKey(ending, TYPE);
}

// Another app may have taken the ending since; then that part stays.
async function turnOff() {
  for (const ending of ENDINGS) if ((await readKey(ending)) === TYPE) await reg('delete', ending, '/f');
  if (await isOn()) await reg('delete', TYPE_KEY, '/f');
}

// Every new version is a new folder, so if this is on, files follow the copy of
// the app that was started last. That goes for WaveCut Pro too.
async function followApp(exe) {
  const command = await readKey(COMMAND_KEY);
  if (command === null && (await readKey(OLD_COMMAND_KEY)) !== null) {
    await turnOn(exe);
    await reg('delete', OLD_TYPE_KEY, '/f');
    return;
  }
  if (command !== null && command !== commandFor(exe)) await turnOn(exe);
}

// Only the packaged Windows app can do this.
function registerFileType(ipcMain, app) {
  const possible = process.platform === 'win32' && app.isPackaged;
  const exe = process.execPath;
  if (possible) followApp(exe).catch(() => {});
  // null: not possible here, so it isn't offered.
  ipcMain.handle('file-type:get', async () => (possible && !(await isOnForEveryone()) ? isOn() : null));
  ipcMain.handle('file-type:set', async (e, on) => {
    if (possible) await (on ? turnOn(exe) : turnOff());
  });
}

module.exports = { registerFileType, isOn, turnOn, turnOff, followApp, readKey, COMMAND_KEY, OLD_COMMAND_KEY, ENDINGS };
