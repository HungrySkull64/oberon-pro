'use strict';
// The check for private things. Everything private here is made up, and put together
// while testing, so that the check doesn't find it in this file.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { privateThings, isPrivateFile } = require('../scripts/private/rules');
const { checkHistory, checkPath } = require('../scripts/check-private');

const KEY = ['sk', 'ant', 'api03', 'made0up1'.repeat(8)].join('-');
const EMAIL = ['someone.private', 'gmail.com'].join('@');
const whats = (text, options) => privateThings(text, options).map((p) => p.what);

function inFolder(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oberon-private-test-'));
  try {
    return run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('keys are found, wherever they are', () => {
  const found = {
    'a Claude key': KEY,
    'a GitHub key': 'ghp' + '_' + 'a1B2'.repeat(9),
    'an Amazon key': 'AKIA' + 'ABCD1234'.repeat(2),
    'a Google key': 'AIza' + 'a1B2c'.repeat(7),
    'an npm key': '//registry.npmjs.org/:_auth' + 'Token=' + 'a1b2'.repeat(6),
    'something called a key or password': `const apiKey ` + `= '${'a1b2'.repeat(6)}'`,
    'a private key': '-----BEGIN ' + `PRIVATE KEY-----\n${'MIIEvQ'.repeat(10)}`,
  };
  for (const [what, text] of Object.entries(found)) {
    assert.deepStrictEqual(whats(`x "${text}" y`), [what]);
    assert.deepStrictEqual(whats(text, { name: 'node_modules/part/index.js' }), [what], "in others' files too");
  }
  assert.deepStrictEqual(whats('task-ant-hill sk-ant- AKIA -----BEGIN ' + 'PRIVATE KEY-----'), []);
});

test('personal email addresses are found, no-reply ones are fine', () => {
  assert.deepStrictEqual(whats(`author Jo <${EMAIL}> 1766000000`), ['a personal email address']);
  assert.deepStrictEqual(whats(['jo', 'some-company.io'].join('@')), ['a personal email address']);
  assert.deepStrictEqual(whats('1+jo@users.noreply.github.com noreply@github.com jo@example.com electron@45.8.2'), []);
});

test('in pictures and programs, only addresses that are no accident count', () => {
  const chance = ['q', 'x7.zk'].join('@');
  assert.deepStrictEqual(whats(chance, { binary: true }), []);
  assert.deepStrictEqual(whats(EMAIL, { binary: true }), ['a personal email address']);
});

test('folders with a name are found on every system', () => {
  for (const at of [['C:', 'Users', 'Zoë', 'a.mp4'].join('\\'), ['C:', 'Users', 'zoe'].join('\\\\')])
    assert.deepStrictEqual(whats(at), ["a folder with somebody's name"]);
  for (const top of ['Users', 'home']) assert.strictEqual(whats(['', top, 'zoe', 'a.mp4'].join('/')).length, 1);
  assert.deepStrictEqual(whats('C:\\Users\\runneradmin\\.cargo /home/runner/work example.org/home/page'), []);
});

test('licenses may name the people who wrote things', () => {
  assert.deepStrictEqual(whats(EMAIL, { name: 'licenses/Part.txt' }), []);
  assert.strictEqual(whats(EMAIL, { name: 'src/licenses.js' }).length, 1);
});

test('files that are made to hold keys are found by name', () => {
  for (const f of ['.env', 'src/.env.local', 'id_ed25519', 'build/sign.pfx']) assert.ok(isPrivateFile(f), f);
  for (const f of ['src/environment.js', 'src/app/keys.js', '.npmrc']) assert.ok(!isPrivateFile(f), f);
});

test('the history is checked too: older versions, messages and who committed', () => {
  inFolder((dir) => {
    const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] });
    const commit = (text, message, email = 'jo@example.com') => {
      fs.writeFileSync(path.join(dir, 'a.txt'), text);
      git('add', '.');
      git('-c', 'user.name=Jo', '-c', `user.email=${email}`, '-c', 'commit.gpgsign=false', 'commit', '-qm', message);
    };
    git('init', '-q');
    commit('fine', 'Fine');
    assert.deepStrictEqual(checkHistory(dir), { count: 2, trouble: [] });
    commit(`one\n${KEY}`, 'Add');
    commit('fine again', 'Take it out');
    commit('more', `Thanks ${EMAIL}`);
    commit('and more', 'By hand', EMAIL);
    const { trouble } = checkHistory(dir);
    assert.strictEqual(trouble.filter((t) => /^a\.txt, line 2: a Claude key \(since commit \w+\)$/.test(t)).length, 1);
    assert.strictEqual(trouble.filter((t) => /^commit \w+ .*: a personal email address$/.test(t)).length, 3);
    assert.ok(!trouble.join().includes(KEY) && !trouble.join().includes(EMAIL), 'it never repeats what it found');
  });
});

test('every file that goes out is checked, and nothing at all is a mistake', () => {
  inFolder((dir) => {
    assert.throws(() => checkPath(dir), /Nothing to check/);
    fs.mkdirSync(path.join(dir, 'app'));
    fs.writeFileSync(path.join(dir, 'app', 'a.bin'), Buffer.from(`\0\0${KEY}\0`));
    fs.writeFileSync(path.join(dir, 'b.txt'), 'fine');
    const { count, trouble } = checkPath(dir);
    assert.strictEqual(count, 2);
    assert.deepStrictEqual(trouble, [`${path.basename(dir)}/app/a.bin: a Claude key`]);
  });
});

const canZip = process.platform !== 'win32' && ['zip', 'unzip'].every((t) => !spawnSync(t, ['-v']).error);

test("the Mac app's zip opens, with links that lead through links", { skip: !canZip }, () => {
  inFolder((dir) => {
    const framework = path.join(dir, 'app', 'Part.framework');
    fs.mkdirSync(path.join(framework, 'Versions', 'A'), { recursive: true });
    fs.writeFileSync(path.join(framework, 'Versions', 'A', 'Part'), Buffer.from(`\0${KEY}\0`));
    fs.symlinkSync('A', path.join(framework, 'Versions', 'Current'));
    fs.symlinkSync('Versions/Current/Part', path.join(framework, 'Part'));
    execFileSync('zip', ['-qry', 'app.zip', 'app'], { cwd: dir });
    const { count, trouble } = checkPath(path.join(dir, 'app.zip'));
    assert.strictEqual(count, 3);
    assert.deepStrictEqual(trouble, ['app.zip/app/Part.framework/Versions/A/Part: a Claude key']);
  });
});

// In a folder, as a Mac refuses to unzip a link that leads out of the zip.
test('where a link points is read, and not followed', { skip: process.platform === 'win32' }, () => {
  inFolder((dir) => {
    fs.symlinkSync(['', 'Users', 'someperson', 'app'].join('/'), path.join(dir, 'home'));
    const { count, trouble } = checkPath(dir);
    assert.strictEqual(count, 1);
    assert.strictEqual(trouble.length, 1);
    assert.match(trouble[0], /\/home, line 1: /);
  });
});
