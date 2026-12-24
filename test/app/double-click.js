#!/usr/bin/env node
'use strict';
// Windows only, on the build machines: starts the packaged app, turns on "Open
// projects by double-click" in its menu, and opens projects the way Explorer
// does, first with the app closed and then with it running.
//   node test/app/double-click.js "dist/Oberon Pro-win32-x64/Oberon Pro.exe"
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { passStartPage } = require('./harness');
const fileType = require('../../src/main/file-type');

if (process.platform !== 'win32' || !process.env.CI) {
  console.log('Only for the Windows build machine, as it changes how Windows opens files');
  process.exit(0);
}

const exe = path.resolve(process.argv[2]);
const recent = path.join(process.env.APPDATA, 'Wave Cut Pro', 'recent-projects.json');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function makeProject(name, ending = 'oberon') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my films '));
  const file = path.join(fs.realpathSync.native(dir), `${name}.${ending}`);
  const tracks = [{ id: 'V1', kind: 'video' }];
  fs.writeFileSync(file, JSON.stringify({ app: 'Oberon Pro', format: 1, media: [], folders: [], tracks, clips: [] }));
  return file;
}

// The app adds a project to its recent list once it has read it.
async function opensByDoubleClick(file) {
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `Invoke-Item -LiteralPath '${file}'`]);
  for (let i = 0; i < 90; i++) {
    if (fs.existsSync(recent) && fs.readFileSync(recent, 'utf8').includes(path.basename(file))) return;
    await wait(1000);
  }
  throw new Error(`${path.basename(file)} did not open`);
}

async function turnOnInMenu() {
  const app = await _electron.launch({ executablePath: exe });
  const page = await app.firstWindow();
  await page.waitForFunction(() => window.__oberon && !window.__oberon.work.busy);
  await passStartPage(page);
  await page.click('#project-btn');
  await page.click('.menu-item:has-text("Open projects by double-click")');
  for (let i = 0; i < 50 && (await fileType.readKey(fileType.ENDINGS[0])) === null; i++) await wait(200);
  assert.strictEqual(await fileType.readKey(fileType.COMMAND_KEY), `"${exe}" "%1"`);
  await app.close();
}

const stopApp = () => {
  try {
    execFileSync('taskkill', ['/F', '/T', '/IM', path.basename(exe)], { stdio: 'ignore' });
  } catch {
    // not running
  }
};

// A window that never opens shouldn't hold up the build.
setTimeout(() => {
  console.error('Gave up after 5 minutes');
  stopApp();
  process.exit(1);
}, 300000);

(async () => {
  try {
    await turnOnInMenu();
    await opensByDoubleClick(makeProject('First film'));
    await opensByDoubleClick(makeProject('Second film'));
    await opensByDoubleClick(makeProject('Older film', 'wavecut'));
    console.log('✓ projects open with a double-click, with the app closed and running');
  } finally {
    stopApp();
    await fileType.turnOff();
  }
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
