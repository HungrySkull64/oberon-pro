'use strict';
// What install-wizard.js needs from Windows: a drive to install on, small
// stand-ins for the app, someone to use the wizard, and a look at what it left.
const assert = require('node:assert');
const { execFileSync, spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { buildInstaller } = require('../../scripts/installer');

const NAME = 'Oberon Pro';
const UNINSTALL_KEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\WaveCutPro';
const PROJECT_KEY = 'Software\\Classes\\OberonPro.Project';
const OLD_NAME = 'WaveCut Pro'; // up to 1.0.1
const OLD_PROJECT_KEY = 'Software\\Classes\\WaveCutPro.Project';
const { APPDATA = '', ProgramData = '', PUBLIC = '', SystemRoot = '', USERPROFILE = '' } = process.env;
const startMenu = 'Microsoft\\Windows\\Start Menu\\Programs';
const links = {
  start: path.join(APPDATA, startMenu, `${NAME}.lnk`),
  desktop: path.join(USERPROFILE, 'Desktop', `${NAME}.lnk`),
  startForAll: path.join(ProgramData, startMenu, `${NAME}.lnk`),
  desktopForAll: path.join(PUBLIC, 'Desktop', `${NAME}.lnk`),
};

const oldLinks = {
  start: path.join(APPDATA, startMenu, `${OLD_NAME}.lnk`),
  desktop: path.join(USERPROFILE, 'Desktop', `${OLD_NAME}.lnk`),
};

const temp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'install-'));
const exists = (file) => fs.existsSync(file);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const inQuotes = (text) => `'${text.replace(/'/g, "''")}'`;
// Answers in UTF-8, as PowerShell would otherwise lose accents.
const powershell = (command) =>
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${command}`],
    { encoding: 'utf8', stdio: 'pipe' },
  ).trim();

async function until(ready, what, seconds = 20) {
  for (let i = 0; i < seconds * 5; i++) {
    if (ready()) return;
    await wait(200);
  }
  throw new Error(`Waited in vain: ${what}`);
}

// A new, empty drive, W:
function addDrive() {
  const script = path.join(temp, 'drive.txt');
  const disk = path.join(temp, 'drive.vhdx');
  const steps = [
    `create vdisk file="${disk}" maximum=8000 type=expandable`,
    'attach vdisk',
    'create partition primary',
    'format fs=ntfs quick',
    'assign letter=W',
  ];
  fs.writeFileSync(script, steps.join('\r\n'));
  execFileSync('diskpart.exe', ['/s', script], { stdio: 'inherit' });
  return 'W:';
}

// Two versions of a tiny app. Its .exe is a Windows tool that can be kept running.
function standIns() {
  const make = (version) => {
    const app = path.join(temp, version);
    fs.mkdirSync(path.join(app, 'resources', 'deep'), { recursive: true });
    fs.copyFileSync(path.join(SystemRoot, 'System32', 'waitfor.exe'), path.join(app, `${NAME}.exe`));
    fs.writeFileSync(path.join(app, `version ${version}.txt`), version);
    fs.writeFileSync(path.join(app, 'resources', 'deep', 'part.txt'), version);
    const out = path.join(temp, `Stand-in-${version}.exe`);
    buildInstaller({ app, out, version });
    return out;
  };
  return { older: make('0.9.0'), newer: make('1.0.0') };
}

// The published setup with the app's old name, installed as people have it, with a
// desktop icon.
async function installOldName(folder) {
  const url = `https://github.com/${process.env.GITHUB_REPOSITORY}/releases/download/v1.0.0/WaveCut-Pro-Setup-1.0.0.exe`;
  const old = path.join(temp, 'old-name.exe');
  const args = ['--fail', '--silent', '--show-error', '--location', '--retry', '3', '--output', old, url];
  execFileSync(path.join(SystemRoot, 'System32', 'curl.exe'), args, { stdio: 'inherit' });
  execFileSync(old, ['/S', `/D=${folder}`], { windowsVerbatimArguments: true });
  assert.ok(exists(path.join(folder, `${OLD_NAME}.exe`)) && exists(oldLinks.start));
  fs.copyFileSync(oldLinks.start, oldLinks.desktop);
}

// Programs started here have an administrator's rights from the start. Another
// administrator's don't: as on a normal computer, Windows has to be asked first.
// The build machine is set to say yes to that by itself.
const OTHER = 'someone';
const password = `Aa1!${randomBytes(5).toString('hex')}`; // more than 14 letters, and "net" asks something

function addPerson() {
  execFileSync('net.exe', ['user', OTHER, password, '/add'], { stdio: 'ignore' });
  execFileSync('net.exe', ['localgroup', 'Administrators', OTHER, '/add'], { stdio: 'ignore' });
}

function startAsPerson(exe) {
  const shared = path.join('W:\\', path.basename(exe)); // they can't look in our temporary folder
  if (!exists(shared)) fs.copyFileSync(exe, shared);
  // Not with powershell(), which would wait for the setup to close too.
  const start = `
    $word = New-Object Security.SecureString
    ${inQuotes(password)}.ToCharArray() | ForEach-Object { $word.AppendChar($_) }
    $who = New-Object PSCredential ${inQuotes(OTHER)}, $word
    Start-Process ${inQuotes(shared)} -Credential $who -WorkingDirectory 'W:\\'`;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', start], { stdio: 'ignore', timeout: 60000 });
}

// Starts a setup (or goes on with the open one) and goes through its pages.
// asPerson: as somebody who isn't an administrator until Windows is asked. stay: leaves it open at the end.
let setup = null;
async function wizard(exe, steps, { asPerson = false, stay = false } = {}) {
  if (exe && asPerson) startAsPerson(exe);
  else if (exe) {
    const running = spawn(exe, []);
    setup = new Promise((resolve) => running.on('close', resolve));
  }
  const file = path.join(temp, 'steps.json');
  fs.writeFileSync(file, JSON.stringify(steps));
  const script = path.join(__dirname, 'wizard-window.ps1');
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Steps', file];
  const seen = execFileSync('powershell.exe', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (!stay && !asPerson) await setup;
  return seen;
}

function readRegistry(key, value) {
  try {
    const [hive, ...rest] = key.split('\\');
    const read = `(Get-Item -LiteralPath ${inQuotes(`Registry::${hive}\\${rest.join('\\')}`)} -ErrorAction Stop).GetValue(${inQuotes(value)})`;
    return powershell(read) || null;
  } catch {
    return null;
  }
}

const opensProjects = (hive) =>
  readRegistry(`${hive}\\${PROJECT_KEY}\\shell\\open\\command`.replace('HKCU', 'HKEY_CURRENT_USER'), '');
const forgetProjects = () => execFileSync('reg.exe', ['delete', `HKCU\\${PROJECT_KEY}`, '/f']);
// Not with WScript.Shell, which reads only the letters of Windows' own language.
const linkTarget = (link) =>
  powershell(
    `(New-Object -ComObject Shell.Application).Namespace(${inQuotes(path.dirname(link))}).ParseName(${inQuotes(path.basename(link))}).GetLink.Path`,
  );

// Everything of that version is there, nothing of another one, and Windows knows.
function isInstalled(home, version, hive = 'HKCU') {
  const ours = fs.readdirSync(home).filter((f) => f.startsWith('version'));
  assert.deepStrictEqual(ours, [`version ${version}.txt`]);
  assert.strictEqual(fs.readFileSync(path.join(home, 'resources', 'deep', 'part.txt'), 'utf8'), version);
  const root = hive === 'HKLM' ? 'HKEY_LOCAL_MACHINE' : 'HKEY_CURRENT_USER';
  assert.strictEqual(readRegistry(`${root}\\${UNINSTALL_KEY}`, 'InstallLocation'), home);
  assert.strictEqual(readRegistry(`${root}\\${UNINSTALL_KEY}`, 'DisplayVersion'), version);
}

function isGone() {
  for (const root of ['HKEY_LOCAL_MACHINE', 'HKEY_CURRENT_USER'])
    for (const key of [UNINSTALL_KEY, PROJECT_KEY, OLD_PROJECT_KEY]) {
      const found = powershell(`Test-Path -LiteralPath ${inQuotes(`Registry::${root}\\${key}`)}`);
      assert.strictEqual(found, 'False', `${root}\\${key}`);
    }
  for (const link of Object.values(links)) assert.ok(!exists(link), link);
}

// By number, as names differ per language: administrators, and Windows itself.
const ADMINISTRATORS = ['S-1-5-18', 'S-1-5-32-544'];
const EVERYONE = '*S-1-1-0';
const letEveryoneChange = (folder) =>
  execFileSync('icacls.exe', [folder, '/grant', `${EVERYONE}:(OI)(CI)F`, '/T'], { stdio: 'ignore' });

// Who owns a file or folder, or may change or remove it.
function whoCanChange(file) {
  const kind = fs.statSync(file).isDirectory() ? 'DirectoryInfo' : 'FileInfo';
  const found = powershell(`
    $acl = [IO.${kind}]::new(${inQuotes(file)}).GetAccessControl()
    $id = [Security.Principal.SecurityIdentifier]
    $acl.GetOwner($id).Value
    $change = [Security.AccessControl.FileSystemRights]'Write, Delete, DeleteSubdirectoriesAndFiles, ChangePermissions, TakeOwnership'
    $acl.GetAccessRules($true, $true, $id) |
      Where-Object { $_.AccessControlType -eq 'Allow' -and ($_.FileSystemRights -band $change) } |
      ForEach-Object { $_.IdentityReference.Value }`);
  return [...new Set(found.split(/\s+/))].sort();
}

// Get-Process fails when the app isn't running yet: that is an empty title, not an error.
const windowTitle = (exe) =>
  powershell(
    `Get-Process ${inQuotes(NAME)} -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq ${inQuotes(exe)} -and $_.MainWindowTitle } | ForEach-Object MainWindowTitle; exit 0`,
  );

function stopApp() {
  try {
    execFileSync('taskkill.exe', ['/F', '/T', '/IM', `${NAME}.exe`], { stdio: 'ignore' });
  } catch {
    // not running
  }
}

// Double-clicked in Explorer, the project reaches the app's list of recent ones.
async function opensProject(file) {
  const tracks = [{ id: 'V1', kind: 'video' }];
  fs.writeFileSync(file, JSON.stringify({ app: NAME, format: 1, media: [], folders: [], tracks, clips: [] }));
  powershell(`Invoke-Item -LiteralPath ${inQuotes(file)}`);
  const recent = path.join(APPDATA, 'Wave Cut Pro', 'recent-projects.json');
  const listed = () => exists(recent) && fs.readFileSync(recent, 'utf8').includes(path.basename(file));
  await until(listed, 'a double-clicked project opens', 90);
}

// The app gets as far as being ready for work, with its engine.
async function engineWorks(exe) {
  const app = await _electron.launch({ executablePath: exe });
  const page = await app.firstWindow();
  await page.waitForFunction(() => window.__oberon && !window.__oberon.work.busy);
  await app.close();
}

module.exports = {
  NAME,
  OLD_NAME,
  links,
  oldLinks,
  exists,
  until,
  addDrive,
  standIns,
  installOldName,
  addPerson,
  wizard,
  isInstalled,
  isGone,
  ADMINISTRATORS,
  letEveryoneChange,
  whoCanChange,
  opensProjects,
  forgetProjects,
  linkTarget,
  windowTitle,
  stopApp,
  opensProject,
  engineWorks,
};
