'use strict';
// Checks the parts WaveCut Pro is built on for known security problems, and that
// Electron, which has the most of them, isn't out of date. CI runs it for every build.
// A problem in something that ships with the app fails; one in a tool that only
// builds or tests it is just mentioned.
//
//   node scripts/check-parts.js
//
// FFmpeg is our own build (ffmpeg-recipe.js), so its age is checked too.
const { execFileSync, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FFMPEG } = require('./ffmpeg-recipe');

const ROOT = path.join(__dirname, '..');
const LATE_AFTER = 14; // days a newer Electron may be out before the build stops
const FFMPEG_LATE_AFTER = 90; // days since the FFmpeg we build was the newest
const DAY = 24 * 3600 * 1000;

// The Rust project's own checker, as they built it.
const AUDIT = 'cargo-audit-x86_64-unknown-linux-gnu-v0.23.0';
const AUDIT_URL = `https://github.com/rustsec/rustsec/releases/download/cargo-audit%2Fv0.23.0/${AUDIT}.tgz`;
const AUDIT_SHA256 = 'b77993532b253fcbf550996d7716465ec3d734d4e74e7f87bfb65a19add0fb59';

// ---------- The sums (test/check-parts.test.js) ----------

// Does the package in this folder go out with the app? Electron is listed as a tool,
// but it is the app's biggest part.
const ships = (lock, folder) => folder === 'node_modules/electron' || !lock.packages[folder]?.dev;

// npm's report as { shipped, tools }: lists of "name: problem (address)".
function sortProblems(report, lock) {
  const found = { shipped: new Set(), tools: new Set() };
  for (const { nodes, via } of Object.values(report.vulnerabilities)) {
    const list = nodes.some((n) => ships(lock, n)) ? found.shipped : found.tools;
    // A name instead of a problem means it only uses a part that has one, listed itself.
    for (const v of via) if (typeof v === 'object') list.add(`${v.name}: ${v.title} (${v.url})`);
  }
  return { shipped: [...found.shipped], tools: [...found.tools] };
}

const numbers = (version) => version.split('.').map(Number);
const newer = (a, b) => {
  const [x, y] = [numbers(a), numbers(b)];
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
};

// What is wrong with using Electron `mine`, or null. `times`: when each version came out.
// Electron looks after its newest three main versions.
function electronTrouble(mine, times, now) {
  const all = Object.keys(times).filter((v) => /^\d+\.\d+\.\d+$/.test(v));
  const main = (v) => numbers(v)[0];
  const newest = Math.max(...all.map(main));
  if (main(mine) <= newest - 3) return `Electron ${mine} no longer gets security fixes: move to ${newest}`;
  const later = all.filter((v) => main(v) === main(mine) && newer(v, mine));
  const late = later.some((v) => now - Date.parse(times[v]) > LATE_AFTER * DAY);
  const best = later.reduce((a, b) => (newer(b, a) ? b : a), mine);
  return late ? `Electron ${mine} is behind: update to ${best}` : null;
}

// What is wrong with an FFmpeg from this date, or null.
const ffmpegTrouble = (date, now) =>
  now - Date.parse(date) > FFMPEG_LATE_AFTER * DAY
    ? `FFmpeg is from ${date}: move to a newer one in scripts/ffmpeg-recipe.js`
    : null;

// ---------- Asking ----------

const npm = (...args) =>
  spawnSync('npm', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8, shell: process.platform === 'win32' });

function askNpm(...args) {
  const { stdout, stderr } = npm(...args, '--json');
  const answer = stdout ? JSON.parse(stdout) : { error: stderr };
  if (answer.error) throw new Error(`npm ${args.join(' ')} failed: ${JSON.stringify(answer.error)}`);
  return answer;
}

async function fetchAudit(dir) {
  const res = await fetch(AUDIT_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${AUDIT_URL}`);
  const file = path.join(dir, 'audit.tgz');
  const bytes = Buffer.from(await res.arrayBuffer());
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== AUDIT_SHA256)
    throw new Error('cargo-audit checksum mismatch');
  fs.writeFileSync(file, bytes);
  execFileSync('tar', ['-xzf', file, '-C', dir]);
  return path.join(dir, AUDIT, 'cargo-audit');
}

// Whether the engine's parts are fine; says itself what isn't.
async function checkEngine() {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    console.log("The engine's parts are checked on Linux only (CI does)");
    return true;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-audit-'));
  try {
    const audit = await fetchAudit(dir);
    const lock = path.join(ROOT, 'engine', 'Cargo.lock');
    return spawnSync(audit, ['audit', '--file', lock], { stdio: 'inherit' }).status === 0;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const { shipped, tools } = sortProblems(askNpm('audit'), lock);
  const { version } = lock.packages['node_modules/electron'];
  const old = electronTrouble(version, askNpm('view', 'electron', 'time'), Date.now());
  for (const t of tools) console.log(`Only in a tool, not in the app: ${t}`);
  const wrong = [...shipped, old, ffmpegTrouble(FFMPEG.date, Date.now())].filter(Boolean);
  if (!(await checkEngine())) wrong.push('The engine has a part with a known problem (above)');
  if (wrong.length) throw new Error(`Known problems in what ships with the app:\n  ${wrong.join('\n  ')}`);
  console.log(`✓ no known problems in what ships with the app (Electron ${version})`);
}

module.exports = { sortProblems, electronTrouble, ffmpegTrouble };

if (require.main === module) {
  main().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
}
