'use strict';
// Looks for private things (private/rules.js) before anything is published. CI runs both
// for every build, and no release draft is made when either finds something.
//
//   node scripts/check-private.js            everything committed: files, all their
//                                            older versions, messages and who made them
//   node scripts/check-private.js PATH...    what goes out: folders, files, zips of the
//                                            app and its install wizard, opened up
//
// Anyone can read what this prints, so it says where something is, never what it is.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { privateThings, isPrivateFile } = require('./private/rules');

const ROOT = path.join(__dirname, '..');
const AT_ONCE = 64 * 1024 * 1024; // bytes of the history to ask Git for at a time

// What is wrong with a file, as lines of "where: what".
function troubleIn(name, bytes, where = name) {
  const binary = bytes.includes(0);
  const text = bytes.toString(binary ? 'latin1' : 'utf8');
  const lineOf = (at) => (binary ? '' : `, line ${text.slice(0, at).split('\n').length}`);
  const found = privateThings(text, { name, binary }).map(({ what, at }) => `${where}${lineOf(at)}: ${what}`);
  return isPrivateFile(name) ? [...found, `${where}: a file that is made to hold keys`] : found;
}

// ---------- Everything committed ----------

const git = (cwd, args, input) => execFileSync('git', args, { cwd, input, maxBuffer: 2 ** 31 - 1 });

// All there is to publish, up to this commit and in every tag: [{ id, type, size, name }].
function objectsIn(repo) {
  if (String(git(repo, ['rev-parse', '--is-shallow-repository'])).trim() !== 'false')
    throw new Error("Only part of the history is here, so it can't be checked: run git fetch --unshallow");
  const list = git(repo, ['rev-list', '--objects', 'HEAD', '--tags']);
  const about = String(
    git(repo, ['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize) %(rest)'], list),
  );
  return about
    .split('\n')
    .filter(Boolean)
    .map((line) => /^(\S+) (\S+) (\d+) (.*)$/.exec(line))
    .map(([, id, type, size, name]) => ({ id, type, size: Number(size), name }))
    .filter(({ type }) => type !== 'tree');
}

// The same list in parts that fit in memory.
function inParts(objects) {
  const parts = [[]];
  let size = 0;
  for (const o of objects) {
    if (size && size + o.size > AT_ONCE) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1).push(o);
    size += o.size;
  }
  return parts;
}

function troubleInObject(repo, { id, type, name }, bytes) {
  if (type !== 'blob') return troubleIn('', bytes, `${type} ${id.slice(0, 7)} (its message, or who made it)`);
  const found = troubleIn(name, bytes);
  if (!found.length) return found;
  const commits = String(git(repo, ['log', '--format=%h', `--find-object=${id}`, 'HEAD', '--tags'])).trim();
  return found.map((f) => `${f} (since commit ${commits.split('\n').at(-1)})`);
}

function checkHistory(repo) {
  const objects = objectsIn(repo);
  const trouble = [];
  for (const part of inParts(objects)) {
    const all = git(repo, ['cat-file', '--batch'], part.map((o) => `${o.id}\n`).join(''));
    let at = 0;
    for (const o of part) {
      const start = all.indexOf('\n', at) + 1; // after the line that says which one this is
      trouble.push(...troubleInObject(repo, o, all.subarray(start, start + o.size)));
      at = start + o.size + 1;
    }
  }
  return { count: objects.length, trouble };
}

// ---------- What goes out ----------

const isArchive = (file) => /\.zip$|(?:^|[\\/])[^\\/]*-Setup-[^\\/]*\.exe$/.test(file);

// Every file and link in a folder. It goes through the folders itself, as Node's own
// recursive listing follows links, also out of the folder.
function filesIn(at) {
  if (!fs.lstatSync(at).isDirectory()) return [at];
  return fs.readdirSync(at).flatMap((name) => filesIn(path.join(at, name)));
}

// A link isn't followed: what it points to is checked by itself. Where it points is read,
// as that can be a personal folder.
const contentsOf = (file) =>
  fs.lstatSync(file).isSymbolicLink() ? Buffer.from(fs.readlinkSync(file)) : fs.readFileSync(file);

function checkFolder(at, shown) {
  const files = filesIn(at);
  if (!files.length) throw new Error(`Nothing to check in ${shown}`);
  const trouble = files.flatMap((f) => {
    const name = path.join(shown, path.relative(at, f)).split(path.sep).join('/');
    return troubleIn(name, contentsOf(f));
  });
  return { count: files.length, trouble };
}

// 7-Zip opens the install wizard too, but not the Mac app: it refuses a link that leads
// through another link, and that app's frameworks are made of those.
function openArchive(file, dir) {
  const from = path.resolve(file);
  const [tool, args] = /\.zip$/i.test(file)
    ? ['unzip', ['-q', from, '-d', dir]]
    : ['7z', ['x', '-y', `-o${dir}`, from]];
  execFileSync(tool, args, { stdio: ['ignore', 'ignore', 'inherit'] });
}

function checkArchive(file) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oberon-private-'));
  try {
    openArchive(file, dir);
    return checkFolder(dir, path.basename(file));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const checkPath = (at) => (isArchive(at) ? checkArchive(at) : checkFolder(at, path.basename(at)));

// ----------

const ADVICE = `Nothing may be published like this. A key: switch it off where it was made first, then take it out.
Already pushed? Then it is public, also after a new commit removes it: the history has to be rewritten.
Not private at all? Say so in scripts/private/rules.js, as narrowly as possible.`;

function main(paths) {
  const results = paths.length ? paths.map(checkPath) : [checkHistory(ROOT)];
  const trouble = [...new Set(results.flatMap((r) => r.trouble))];
  if (trouble.length) throw new Error(`Private things found:\n  ${trouble.join('\n  ')}\n\n${ADVICE}`);
  const count = results.reduce((n, r) => n + r.count, 0);
  console.log(
    `✓ no keys, personal email addresses or personal folders in ${count} ${paths.length ? 'files' : 'commits and files'}`,
  );
}

module.exports = { checkHistory, checkPath };

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
