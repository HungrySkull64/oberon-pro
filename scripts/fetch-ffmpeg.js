'use strict';
/*
 * Puts the FFmpeg that WaveCut Pro uses into build/ffmpeg/, with its licence. Windows and
 * Linux take the one build-ffmpeg.js made, which is the one that ships. Without it, they
 * download one that is only for trying the app on your own computer: package.js refuses it.
 * The Mac's is downloaded. Downloads are checked against their published SHA-256. Also writes SOURCE.txt saying exactly
 * which FFmpeg source it was built from (FFmpeg is GPL: its source must stay
 * available to anyone who gets the binary).
 *
 *   node scripts/fetch-ffmpeg.js [--platform=win32|linux|darwin] [--arch=x64|arm64] [--force]
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

// Which FFmpeg to fetch: this computer's, unless --platform=win32|linux|darwin
// and --arch=x64|arm64 say otherwise (CI builds both Mac kinds on one runner).
const argOf = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
const PLATFORM = argOf('platform') || process.platform;
const ARCH = argOf('arch') || process.arch;
const EXE = PLATFORM === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
// Windows and Linux, to try the app: yt-dlp's FFmpeg builds (GPL). Mac: Martin Riedl's
// signed release builds (GPL). His Linux ones are nonfree: they may not be shared.
const SCRIPTS = 'https://github.com/yt-dlp/FFmpeg-Builds';
const YTDLP = `${SCRIPTS}/releases/download/latest/`;
const NAME =
  PLATFORM === 'win32'
    ? 'ffmpeg-master-latest-win64-gpl.zip'
    : PLATFORM === 'linux'
      ? `ffmpeg-master-latest-${ARCH === 'arm64' ? 'linuxarm64' : 'linux64'}-gpl.tar.xz`
      : 'ffmpeg.zip';
const MAC_URL = `https://ffmpeg.martin-riedl.de/redirect/latest/macos/${ARCH === 'arm64' ? 'arm64' : 'amd64'}/release/ffmpeg.zip`;
const OUT = path.join(__dirname, '..', 'build', 'ffmpeg');

async function get(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

function find(dir, name) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) {
      const r = find(f, name);
      if (r) return r;
    } else if (e.name.toLowerCase() === name.toLowerCase()) return f;
  }
  return null;
}

/** Download the archive and check its published SHA-256. Returns { buf, sha, url }. */
async function download() {
  if (PLATFORM === 'darwin') {
    const res = await fetch(MAC_URL, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${MAC_URL}`);
    const buf = Buffer.from(await res.arrayBuffer());
    // The redirect lands on a versioned file; its checksum sits beside it.
    const want = (await get(`${res.url}.sha256`)).toString('utf8').trim().split(/\s+/)[0];
    return { buf, want, url: res.url };
  }
  const sums = (await get(YTDLP + 'checksums.sha256')).toString('utf8');
  const want = (sums.split('\n').find((l) => l.trim().endsWith(NAME)) || '').split(/\s+/)[0];
  return { buf: await get(YTDLP + NAME), want, url: YTDLP + NAME };
}

// Is the right FFmpeg already here?
function alreadyHere(target) {
  const stamp = path.join(OUT, 'TARGET');
  const same = fs.existsSync(stamp) ? fs.readFileSync(stamp, 'utf8').trim() === target : PLATFORM === 'win32';
  return same && [EXE, 'SOURCE.txt'].every((f) => fs.existsSync(path.join(OUT, f)));
}

// The archive's SHA-256, once it is known to be the published one.
function checkedSha({ buf, want, url }) {
  if (!/^[a-f0-9]{64}$/i.test(want || '')) throw new Error('No checksum published for ' + url);
  const have = crypto.createHash('sha256').update(buf).digest('hex');
  if (have !== want.toLowerCase()) throw new Error('FFmpeg checksum mismatch');
  return have;
}

function unpack(buf, dir) {
  const file = path.join(dir, NAME);
  fs.writeFileSync(file, buf);
  if (NAME.endsWith('.tar.xz')) execFileSync('tar', ['-xJf', file, '-C', dir]);
  else if (process.platform === 'win32') execFileSync('tar', ['-xf', file, '-C', dir]);
  else execFileSync('unzip', ['-q', '-o', file, '-d', dir]);
}

const firstMatch = (pattern, text, group = 1) => (pattern.exec(text) || [])[group] || '';

// Which FFmpeg this is: { build, commit } for a git build, { release } for a
// release. The version is baked into the program: a git build such as
// N-130249-gb7fe65b00b-20261218, or a release such as "ffmpeg version 9.1".
function versionOf(exe, url) {
  const text = fs.readFileSync(exe).toString('latin1');
  const build = firstMatch(/N-\d+-g[0-9a-f]{7,40}(?:-\d{8})?/, text, 0);
  const commit = firstMatch(/-g([0-9a-f]{7,40})/, build);
  if (commit) return { build, commit, release: '' };
  // Mac downloads land on a versioned path such as .../1795207104_9.1/ffmpeg.zip.
  const release =
    firstMatch(/ffmpeg version (?:n)?(\d+\.\d+(?:\.\d+)?)/, text) || firstMatch(/\/\d+_(\d+\.\d+(?:\.\d+)?)\//, url);
  return { build, commit, release };
}

// The license text. Mac builds come without one: use FFmpeg's own GPLv3 text.
async function licenseText(dir, { release }) {
  const file = find(dir, 'LICENSE.txt');
  if (file) return fs.readFileSync(file);
  const ref = release ? `n${release}` : 'master';
  return get(`https://raw.githubusercontent.com/FFmpeg/FFmpeg/${ref}/COPYING.GPLv3`);
}

// Where the build came from, for SOURCE.txt.
function originLines(url, scripts) {
  if (PLATFORM === 'darwin') {
    return [
      'This is an unmodified, signed build from https://ffmpeg.martin-riedl.de',
      `Downloaded from: ${url}`,
      'Build scripts: https://git.martin-riedl.de/ffmpeg/build-script',
    ];
  }
  return [
    `This is an unmodified build from ${SCRIPTS}`,
    `Build scripts: ${SCRIPTS}/tree/${scripts}`,
    'They name the address and exact version of every library built into it (in scripts.d).',
    `Build scripts archive: ${SCRIPTS}/archive/${scripts}.tar.gz`,
  ];
}

// Where to get exactly this version's source, for SOURCE.txt.
function sourceLines({ commit, release }) {
  const repo = 'https://github.com/FFmpeg/FFmpeg';
  if (!commit && !release) return [`FFmpeg source: ${repo}`, ''];
  return [
    `FFmpeg source for this exact version: ${repo}/tree/${commit || `n${release}`}`,
    `Source archive: ${repo}/archive/${commit || `refs/tags/n${release}`}.tar.gz`,
  ];
}

function sourceText({ target, name, sha, url, version, scripts }) {
  const label = version.build || version.release;
  return [
    `FFmpeg (${EXE}) included with WaveCut Pro (${target})`,
    '',
    `Build: ${name}${label ? ` (FFmpeg ${label})` : ''}`,
    `SHA-256 of the downloaded archive: ${sha}`,
    'Licence: GNU General Public License v3 (see LICENSE.txt next to this file).',
    '',
    ...originLines(url, scripts),
    ...sourceLines(version),
    'Copies are also attached to each WaveCut Pro release on GitHub:',
    'https://github.com/HungrySkull64/wavecut-pro/releases',
    '',
  ].join('\n');
}

// The exact build scripts behind the newest build: the commit its tag is on.
function scriptsCommit() {
  if (PLATFORM === 'darwin') return '';
  const answer = execFileSync('git', ['ls-remote', SCRIPTS, 'refs/tags/latest'], { encoding: 'utf8' });
  const commit = firstMatch(/^([0-9a-f]{40})\s/, answer);
  if (!commit) throw new Error('No commit found for the FFmpeg build scripts');
  return commit;
}

// The one build-ffmpeg.js made, if it is there.
function useOurs(target) {
  const ours = path.join(__dirname, '..', 'build', `ffmpeg-${PLATFORM}`);
  if (ARCH !== 'x64' || !fs.existsSync(path.join(ours, EXE))) return false;
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.cpSync(ours, OUT, { recursive: true });
  fs.chmodSync(path.join(OUT, EXE), 0o755);
  console.log(`FFmpeg ready in build/ffmpeg (${target}, our own build)`);
  return true;
}

async function main() {
  const target = `${PLATFORM}-${ARCH}`;
  if (useOurs(target)) return;
  if (!process.argv.includes('--force') && alreadyHere(target)) {
    console.log('FFmpeg already in build/ffmpeg (use --force to refresh)');
    return;
  }
  const scripts = scriptsCommit();
  const archive = await download();
  const sha = checkedSha(archive);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ffmpeg-'));
  unpack(archive.buf, tmp);
  const exe = find(tmp, EXE);
  if (!exe) throw new Error('FFmpeg archive looked wrong');
  const version = versionOf(exe, archive.url);
  const license = await licenseText(tmp, version);
  // yt-dlp's folder name carries the build, e.g. ffmpeg-N-121234-gabc1234-win64-gpl.
  const folder = fs.readdirSync(tmp).find((n) => n.startsWith('ffmpeg-') && !/\.(zip|xz)$/.test(n));
  const name = folder || NAME;

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const save = (file, content) => fs.writeFileSync(path.join(OUT, file), content);
  fs.copyFileSync(exe, path.join(OUT, EXE));
  if (PLATFORM !== 'win32') fs.chmodSync(path.join(OUT, EXE), 0o755);
  save('LICENSE.txt', license);
  save('SOURCE.txt', sourceText({ target, name, sha, url: archive.url, version, scripts }));
  if (version.commit) save('COMMIT', version.commit);
  if (version.release) save('TAG', `n${version.release}`);
  save('TARGET', target);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`FFmpeg ready in build/ffmpeg (${target}, ${name})`);
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
