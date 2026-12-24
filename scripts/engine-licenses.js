'use strict';
// Puts the licenses of the Rust parts that are built into the engine in one text.
// Their authors ask for their license to go along with every copy.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
// napi-rs leaves its license out of the parts it publishes.
const NAPI = path.join(root, 'licenses', 'napi-rs.txt');

// The files with license texts among these names. Where a part offers a choice of
// licenses, all of them are kept.
const licenseFiles = (names) => names.filter((n) => /^(licen[cs]e|copying|unlicense|notice)/i.test(n)).sort();

// The parts that end up in the engine, from cargo's lists of parts and of who uses whom.
// Parts that only build it are left out.
function partsOf({ packages, resolve }) {
  const nodes = new Map(resolve.nodes.map((n) => [n.id, n]));
  const found = new Set();
  const visit = (id) => {
    if (found.has(id)) return;
    found.add(id);
    for (const { pkg, dep_kinds: kinds } of nodes.get(id).deps) if (kinds.some((k) => k.kind === null)) visit(pkg);
  };
  const own = packages.filter((p) => p.source === null).map((p) => p.id);
  own.forEach(visit);
  return packages.filter((p) => found.has(p.id) && p.source !== null).sort((a, b) => a.name.localeCompare(b.name));
}

function textsOf({ name, manifest_path: manifest }) {
  const folder = path.dirname(manifest);
  const files = licenseFiles(fs.readdirSync(folder)).map((f) => path.join(folder, f));
  if (!files.length && name.startsWith('napi')) files.push(NAPI);
  if (!files.length) throw new Error(`No license text for ${name}: add it to licenses/`);
  return files.map((f) => fs.readFileSync(f, 'utf8').trim());
}

function engineLicenses() {
  const system = /^host: (\S+)$/m.exec(execFileSync('rustc', ['-vV'], { encoding: 'utf8' }))[1];
  const args = ['metadata', '--format-version', '1', '--locked', '--filter-platform', system];
  const options = { cwd: path.join(root, 'engine'), encoding: 'utf8', maxBuffer: 1e8 };
  const parts = partsOf(JSON.parse(execFileSync('cargo', args, options)));
  const line = '='.repeat(78);
  const one = (p) =>
    [line, `${p.name} ${p.version} (${p.license})`, p.repository || '', line, '', ...textsOf(p)].join('\n');
  return ["The Rust parts built into WaveCut Pro's engine, and their licenses.", ...parts.map(one), ''].join('\n\n');
}

module.exports = { engineLicenses, partsOf, licenseFiles };
