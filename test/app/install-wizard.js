#!/usr/bin/env node
'use strict';
// Windows only, on the build machines: goes through the install wizard with a
// small stand-in for the app, into all sorts of folders on a drive of its own,
// then installs the real app and opens it.
//   node test/app/install-wizard.js dist/Oberon-Pro-Setup-1.0.0.exe [folder for pictures]
// With - for the setup, only the stand-in is used.
const assert = require('node:assert');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const m = require('./install-machine');

if (process.platform !== 'win32' || !process.env.CI) {
  console.log('Only for the Windows build machine, as it installs and removes programs');
  process.exit(0);
}

const setupOfApp = path.resolve(process.argv[2]);
const pictures = process.argv[3] && path.resolve(process.argv[3]);
const picture = (name) => (pictures ? path.join(pictures, `${name}.png`) : undefined);
const { NAME, exists, links } = m;

const open = `Open ${NAME} now`;
const icon = 'Put an icon on the desktop';
const LICENSE = { see: 'I Agree', press: 'I Agree' };
const into = (folder) => ({ see: 'Destination Folder', folder, press: 'Install' });
const lastPage = (more) => ({ see: `${NAME} is ready`, untick: [open], press: 'Finish', ...more });

const tests = {
  async 'onto a bare, empty drive'({ older, drive }) {
    const seen = await m.wizard(older, [
      { ...LICENSE, picture: picture('1-license') },
      { ...into(`${drive}\\`), picture: picture('2-folder') },
      lastPage({ picture: picture('3-ready') }),
    ]);
    assert.match(seen, new RegExp(`'${open}' was ticked`));
    const home = `${drive}\\${NAME}`;
    m.isInstalled(home, '0.9.0');
    assert.deepStrictEqual(
      fs.readdirSync(`${drive}\\`).filter((f) => !/^(\$|System)/.test(f)),
      [NAME],
    );
    assert.ok(exists(links.start) && exists(links.desktop), 'Start menu and desktop icon');
    assert.strictEqual(m.linkTarget(links.desktop), `${home}\\${NAME}.exe`);
    assert.strictEqual(m.opensProjects('HKCU'), `"${home}\\${NAME}.exe" "%1"`);
  },

  async 'a newer version, into another folder with spaces and accents'({ newer, drive }) {
    const mine = `${drive}\\${NAME}\\My film.oberon`;
    fs.writeFileSync(mine, 'mine');
    const parent = `${drive}\\My apps\\Vidéo 映像 $1`;
    await m.wizard(newer, [LICENSE, into(`${parent}\\`), lastPage({ untick: [open, icon] })]);
    m.isInstalled(`${parent}\\${NAME}`, '1.0.0');
    assert.deepStrictEqual(fs.readdirSync(path.dirname(mine)), ['My film.oberon'], 'only their own file stays');
    assert.ok(!exists(links.desktop), 'no desktop icon');
    assert.strictEqual(m.linkTarget(links.start), `${parent}\\${NAME}\\${NAME}.exe`);
  },

  async 'the same version again: the choices stay as they were'({ newer, drive }) {
    m.forgetProjects();
    const seen = await m.wizard(newer, [
      LICENSE,
      { see: 'Destination Folder', press: 'Install' },
      lastPage({ untick: [open, icon] }),
    ]);
    assert.match(seen, new RegExp(`'${icon}' was not ticked`));
    m.isInstalled(`${drive}\\My apps\\Vidéo 映像 $1\\${NAME}`, '1.0.0');
    assert.strictEqual(m.opensProjects('HKCU'), null, 'turned off in the app, so it stays off');
  },

  async 'while the app is open'({ newer, drive }) {
    const running = spawn(`${drive}\\My apps\\Vidéo 映像 $1\\${NAME}\\${NAME}.exe`, ['OberonTest', '/t', '300']);
    const closed = new Promise((r) => running.on('close', r));
    const stop = { see: 'is still open', picture: picture('4-still-open') };
    await m.wizard(newer, [LICENSE, { see: 'Destination Folder', press: 'Install' }, stop], { stay: true });
    running.kill();
    await closed;
    await m.wizard(null, [{ see: 'is still open', press: 'Retry' }, lastPage({ tick: [icon] })]);
    assert.ok(exists(links.desktop), 'the icon is back');
  },

  async 'a drive that is not there, and a name that is too long'({ newer, drive }) {
    const long = `${drive}\\${'long name '.repeat(23)}x`;
    await m.wizard(newer, [
      LICENSE,
      { see: 'Destination Folder', folder: 'Q:\\', greyed: 'Install' },
      into(long),
      { see: 'too long', greyed: 'Install', picture: picture('5-too-long'), press: 'Back' },
      { see: 'Destination Folder', press: 'Cancel' },
    ]);
  },

  async 'removing it'({ drive }) {
    const home = `${drive}\\My apps\\Vidéo 映像 $1\\${NAME}`;
    fs.writeFileSync(`${home}\\resources.txt`, 'mine');
    const copies = path.join(process.env.LOCALAPPDATA, NAME, 'Light copies');
    fs.mkdirSync(copies, { recursive: true });
    await m.wizard(`${home}\\Uninstall ${NAME}.exe`, [
      { see: 'Your projects, videos and settings stay', picture: picture('6-remove'), press: 'Uninstall' },
      { see: 'Uninstallation Complete', press: 'Close' },
    ]);
    await m.until(() => !exists(`${home}\\Uninstall ${NAME}.exe`), 'the uninstaller is gone');
    assert.deepStrictEqual(fs.readdirSync(home), ['resources.txt']);
    m.isGone();
    assert.ok(!exists(copies), 'no lighter copies left');
  },

  async 'over WaveCut Pro, as the app was called'({ newer, drive }) {
    const before = `${drive}\\Mine\\${m.OLD_NAME}`;
    await m.installOldName(before);
    const last = lastPage({ tick: [icon] }); // says how it was, too
    const seen = await m.wizard(newer, [LICENSE, { see: 'Destination Folder', press: 'Install' }, last]);
    assert.match(seen, new RegExp(`'${icon}' was ticked`), 'there was a desktop icon, so it stays');
    const home = `${drive}\\Mine\\${NAME}`;
    m.isInstalled(home, '1.0.0');
    assert.ok(!exists(before), 'the old app is gone');
    for (const link of Object.values(m.oldLinks)) assert.ok(!exists(link), link);
    assert.strictEqual(m.linkTarget(links.desktop), `${home}\\${NAME}.exe`);
    assert.strictEqual(m.opensProjects('HKCU'), `"${home}\\${NAME}.exe" "%1"`);
    execFileSync(`${home}\\Uninstall ${NAME}.exe`, ['/S', `_?=${home}`], { windowsVerbatimArguments: true });
    m.isGone();
    // The next person installs here too, and may not remove a folder that is ours.
    fs.rmSync(path.dirname(home), { recursive: true });
  },

  async 'Program Files, for someone who has to ask Windows first'({ newer, drive }) {
    m.addPerson();
    const before = `${drive}\\Mine\\${NAME}`;
    await m.wizard(newer, [LICENSE, into(`${drive}\\Mine`), lastPage()], { asPerson: true });
    assert.ok(exists(`${before}\\${NAME}.exe`));
    const permission = { see: 'Only an administrator can install here', press: 'Continue' };
    await m.wizard(
      newer,
      [LICENSE, into(process.env.ProgramFiles), { ...permission, picture: picture('7-permission') }, lastPage()],
      { asPerson: true },
    );
    const home = path.join(process.env.ProgramFiles, NAME);
    m.isInstalled(home, '1.0.0', 'HKLM');
    await m.until(() => !exists(before), 'the copy for one person is gone');
    await m.until(() => exists(links.desktopForAll), 'the desktop icon');
    assert.ok(exists(links.startForAll));
  },

  async 'from there to a drive: only administrators can change it'({ newer, drive }) {
    const home = `${drive}\\${NAME}`;
    // Somebody was there first.
    fs.mkdirSync(home, { recursive: true });
    for (const file of ['profapi.dll', `${NAME}.exe`, 'My film.oberon']) fs.writeFileSync(`${home}\\${file}`, 'theirs');
    m.letEveryoneChange(home);
    const shared = {
      see: 'others could swap its files',
      greyed: 'Install',
      picture: picture('8-shared'),
      press: 'Back',
    };
    const permission = { see: 'Only an administrator can install here', press: 'Continue' };
    await m.wizard(newer, [LICENSE, into(`${drive}\\Shared`), shared, into(`${drive}\\`), permission, lastPage()], {
      asPerson: true,
    });
    m.isInstalled(home, '1.0.0', 'HKLM');
    assert.ok(!exists(path.join(process.env.ProgramFiles, NAME)), 'it has moved');
    for (const place of ['', `\\${NAME}.exe`, `\\Uninstall ${NAME}.exe`, '\\resources\\deep\\part.txt'])
      assert.deepStrictEqual(m.whoCanChange(home + place), m.ADMINISTRATORS, place || 'the folder');
    assert.ok(!exists(`${home}\\profapi.dll`) && exists(`${home}\\profapi.dll.old`), 'nothing of theirs is loaded');
    assert.strictEqual(fs.readFileSync(`${home}\\My film.oberon`, 'utf8'), 'theirs');
  },

  async 'the same again there, and removing it'({ newer, drive }) {
    const home = `${drive}\\${NAME}`;
    execFileSync(newer, ['/S']);
    m.isInstalled(home, '1.0.0', 'HKLM');
    assert.deepStrictEqual(m.whoCanChange(home), m.ADMINISTRATORS);
    execFileSync(`${home}\\Uninstall ${NAME}.exe`, ['/S', `_?=${home}`], { windowsVerbatimArguments: true });
    m.isGone();
  },

  async 'the real app, opened by the wizard'({ drive }) {
    const parent = `${drive}\\Vidéo 映像`;
    await m.wizard(setupOfApp, [LICENSE, into(parent), { see: `${NAME} is ready`, tick: [open], press: 'Finish' }]);
    const exe = `${parent}\\${NAME}\\${NAME}.exe`;
    await m.until(() => m.windowTitle(exe).includes(NAME), 'the app opens', 90);
    await m.opensProject(`${drive}\\First film.oberon`);
    await m.opensProject(`${drive}\\Older film.wavecut`);
    m.stopApp();
    await m.engineWorks(exe);
    execFileSync(`${parent}\\${NAME}\\Uninstall ${NAME}.exe`, ['/S', `_?=${parent}\\${NAME}`], {
      windowsVerbatimArguments: true,
    });
    m.isGone();
  },
};

// A window that never opens shouldn't hold up the build.
setTimeout(() => {
  console.error('Gave up after 15 minutes');
  m.stopApp();
  process.exit(1);
}, 900000);

(async () => {
  const setting = { ...m.standIns(), drive: m.addDrive() };
  if (pictures) fs.mkdirSync(pictures, { recursive: true });
  if (process.argv[2] === '-') delete tests['the real app, opened by the wizard'];
  for (const [name, test] of Object.entries(tests)) {
    const start = Date.now();
    await test(setting);
    console.log(`✓ ${name} (${Math.round((Date.now() - start) / 1000)} s)`);
  }
  process.exit(0);
})().catch((e) => {
  console.error(e);
  m.stopApp();
  process.exit(1);
});
