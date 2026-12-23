'use strict';
// Builds the Windows install wizard from the app that `npm run package` made:
// dist/WaveCut-Pro-Setup-<version>.exe. Needs NSIS (nsis.sourceforge.io).
//   node scripts/installer.js
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { appFiles } = require('./installer/app-files');
const { licenseText } = require('./installer/license-text');

const root = path.join(__dirname, '..');

// NSIS doesn't add itself to Windows' list of commands.
function makensis() {
  const usual = path.join(process.env['ProgramFiles(x86)'] || '', 'NSIS', 'makensis.exe');
  return process.platform === 'win32' && fs.existsSync(usual) ? usual : 'makensis';
}

// `app` is the packaged app's folder, `out` the .exe to make.
function buildInstaller({ app, out, version }) {
  const generated = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-installer-'));
  fs.writeFileSync(path.join(generated, 'files.nsh'), '\ufeff' + appFiles(app));
  fs.writeFileSync(path.join(generated, 'license.txt'), '\ufeff' + licenseText().replace(/\n/g, '\r\n'));
  const settings = Object.entries({ VERSION: version, OUT: out, GENERATED: generated, ROOT: root });
  const script = path.join(__dirname, 'installer', 'wizard.nsi');
  // -WX: a warning is a mistake too.
  execFileSync(makensis(), ['-V2', '-WX', ...settings.map(([k, v]) => `-D${k}=${v}`), script], { stdio: 'inherit' });
  fs.rmSync(generated, { recursive: true });
}

module.exports = { buildInstaller };

if (require.main === module) {
  const { version } = require('../package.json');
  const out = path.join(root, 'dist', `WaveCut-Pro-Setup-${version}.exe`);
  buildInstaller({ app: path.join(root, 'dist', 'WaveCut Pro-win32-x64'), out, version });
  console.log(`Installer: ${path.relative(root, out)}`);
}
