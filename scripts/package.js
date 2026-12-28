'use strict';
// Builds a ready-to-run Oberon Pro for this computer's system into dist/:
// takes FFmpeg (build-ffmpeg.js makes it) and the speech model, builds the Rust engine, packages the app, and adds the
// license files. On Windows the result has "Oberon Pro.exe" to double-click.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { engineLicenses } = require('./engine-licenses');
const { forbidden } = require('./ffmpeg-recipe');

const root = path.join(__dirname, '..');
const run = (cmd, args) =>
  execFileSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });

run('node', ['scripts/fetch-ffmpeg.js']);
const program = path.join(root, 'build', 'ffmpeg', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
const trouble = forbidden(fs.readFileSync(program));
if (trouble) throw new Error(`This FFmpeg may not ship: ${trouble}. See scripts/build-ffmpeg.js`);
run('node', ['scripts/fetch-speech.js']);
run('node', ['scripts/build-engine.js']);

// ONNX Runtime comes with its libraries for every system; the app needs its own.
const mine = `${process.platform}/${process.arch}`;
const otherSystems = new RegExp(`^/node_modules/onnxruntime-node/bin/napi-v\\d+/(?!${mine}|${process.platform}$)`);

const { packager } = require('@electron/packager');
(async () => {
  const [out] = await packager({
    dir: root,
    name: 'Oberon Pro',
    executableName: process.platform === 'linux' ? 'oberon-pro' : 'Oberon Pro',
    out: path.join(root, 'dist'),
    overwrite: true,
    prune: true,
    asar: false,
    // Windows gets the wave icon on the .exe; Mac builds are unsigned and use the default for now.
    icon: process.platform === 'win32' ? path.join(root, 'build', 'icon.ico') : undefined,
    ignore: [
      /^\/dist/,
      /^\/build/,
      /^\/engine/,
      /^\/test/,
      /^\/docs/,
      /^\/scripts/,
      /^\/models/,
      /^\/licenses/,
      otherSystems,
      /^\/\.github/,
      /^\/eslint\.config\.js/,
      /^\/\.prettier/,
      /^\/CLAUDE\.md/,
    ],
    extraResource: [
      path.join(root, 'build', 'ffmpeg'),
      path.join(root, 'build', 'speech'),
      path.join(root, 'models', 'subject'),
      path.join(root, 'engine', 'oberon_engine.node'),
      ...(process.platform === 'win32' ? [path.join(root, 'engine', 'oberon-reader.exe')] : []),
    ],
    appCopyright: 'Copyright (c) 2026 HungrySkullMedia',
    win32metadata: { CompanyName: 'HungrySkullMedia', ProductName: 'Oberon Pro', FileDescription: 'Oberon Pro' },
    appBundleId: 'io.github.hungryskull64.oberon-pro',
  });
  // On a Mac the app is a bundle; license files sit beside it.
  for (const [from, to] of [
    ['LICENSE', 'Oberon-Pro-LICENSE.txt'],
    ['DISCLAIMER.md', 'DISCLAIMER.md'],
    ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md'],
    ['build/ffmpeg/LICENSE.txt', 'FFmpeg-LICENSE.txt'],
    ['build/ffmpeg/SOURCE.txt', 'FFmpeg-SOURCE.txt'],
    ['build/speech/LICENSE.txt', 'Speech-model-LICENSE.txt'],
    ['models/subject/LICENSE.txt', 'Subject-model-LICENSE.txt'],
  ])
    fs.copyFileSync(path.join(root, from), path.join(out, to));
  fs.cpSync(path.join(root, 'licenses'), path.join(out, 'licenses'), { recursive: true });
  fs.writeFileSync(path.join(out, 'licenses', 'Engine.txt'), engineLicenses());
  console.log(`Packaged: ${path.relative(root, out)}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
