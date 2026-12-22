'use strict';
// Builds a ready-to-run Wave Cut Pro for this computer's system into dist/:
// fetches FFmpeg and the speech model, builds the Rust engine, packages the app, and adds the
// license files. On Windows the result has "Wave Cut Pro.exe" to double-click.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const run = (cmd, args) =>
  execFileSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });

run('node', ['scripts/fetch-ffmpeg.js']);
run('node', ['scripts/fetch-speech.js']);
run('node', ['scripts/build-engine.js']);

const { packager } = require('@electron/packager');
(async () => {
  const [out] = await packager({
    dir: root,
    name: 'Wave Cut Pro',
    executableName: process.platform === 'linux' ? 'wavecut-pro' : 'Wave Cut Pro',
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
      /^\/\.github/,
      /^\/eslint\.config\.js/,
      /^\/\.prettier/,
      /^\/CLAUDE\.md/,
    ],
    extraResource: [
      path.join(root, 'build', 'ffmpeg'),
      path.join(root, 'build', 'speech'),
      path.join(root, 'engine', 'wavecut_engine.node'),
    ],
    appCopyright: 'Copyright (c) 2026 HungrySkull Media',
    win32metadata: { CompanyName: 'HungrySkull Media', ProductName: 'Wave Cut Pro', FileDescription: 'Wave Cut Pro' },
    appBundleId: 'io.github.blurp64.wavecut',
  });
  // On a Mac the app is a bundle; license files sit beside it.
  for (const [from, to] of [
    ['LICENSE', 'Wave-Cut-Pro-LICENSE.txt'],
    ['DISCLAIMER.md', 'DISCLAIMER.md'],
    ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md'],
    ['build/ffmpeg/LICENSE.txt', 'FFmpeg-LICENSE.txt'],
    ['build/ffmpeg/SOURCE.txt', 'FFmpeg-SOURCE.txt'],
    ['build/speech/LICENSE.txt', 'Speech-model-LICENSE.txt'],
  ])
    fs.copyFileSync(path.join(root, from), path.join(out, to));
  console.log(`Packaged: ${path.relative(root, out)}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
