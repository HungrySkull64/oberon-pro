'use strict';
// The link to the Driftwave player, against a stand-in for it, and what the button says.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDriftwaveLink, linkAddress, readPlayerState } = require('../src/main/driftwave-link');
const { fakeDriftwave } = require('./fake-driftwave');
const { load } = require('./window-script');

const FILE = path.resolve('clip.mp4');
const STATE = { path: FILE, link: null, time: 12.5 };

// Runs `use` with an address of its own, and a link to it that is off at first.
async function withLink(use) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecut-link-'));
  const address = process.platform === 'win32' ? `\\\\.\\pipe\\${path.basename(dir)}` : path.join(dir, 'link.sock');
  let now = null;
  const link = createDriftwaveLink({ address, retry: 20, tell: (s) => (now = s) });
  const until = async (ready) => {
    for (let i = 0; i < 250 && !(now && ready(now)); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(now && ready(now), `still ${JSON.stringify(now)}`);
  };
  const players = [];
  const start = async (state = STATE) => {
    players.push(await fakeDriftwave(address, state));
    return players.at(-1);
  };
  try {
    await use({ link, until, start });
  } finally {
    link.turn(false);
    for (const p of players) await p.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('the address is the one Driftwave listens at', () => {
  assert.strictEqual(linkAddress('win32', 'Jo Ann', 'x'), '\\\\.\\pipe\\driftwave-editor-link-Jo_Ann');
  assert.strictEqual(linkAddress('win32', '', 'x'), '\\\\.\\pipe\\driftwave-editor-link-user');
  assert.strictEqual(
    linkAddress('linux', 'jo', path.join('/home/jo/.config')),
    path.join('/home/jo/.config', 'Driftwave Media Player', 'editor-link.sock'),
  );
});

test('a state that makes no sense counts as nothing playing', () => {
  assert.deepStrictEqual(readPlayerState({ path: 'not/absolute.mp4', time: 'x' }), {
    path: null,
    name: null,
    link: false,
    time: 0,
  });
  assert.strictEqual(readPlayerState({ path: FILE, time: -3 }).time, 0);
});

test('off until turned on, then says hello first and learns what is playing', () =>
  withLink(async ({ link, until, start }) => {
    const player = await start();
    await assert.rejects(link.ask('state'), /isn't connected/);
    assert.deepStrictEqual(player.heard, []);
    link.turn(true);
    await until((s) => s.connected);
    assert.deepStrictEqual(player.heard, [{ cmd: 'hello' }, { cmd: 'state' }]);
    assert.strictEqual(link.status().playing.path, FILE);
    assert.strictEqual(link.turn(false).connected, false);
  }));

test('waits for Driftwave to start, and finds it again after it was closed', () =>
  withLink(async ({ link, until, start }) => {
    link.turn(true);
    await new Promise((r) => setTimeout(r, 60));
    const first = await start();
    await until((s) => s.connected);
    await first.close();
    await until((s) => !s.connected);
    await start();
    await until((s) => s.connected);
  }));

test('follows what is opened there, even when a message comes in pieces', () =>
  withLink(async ({ link, until, start }) => {
    const player = await start({ path: null, link: null });
    link.turn(true);
    await until((s) => s.connected && !s.playing.path);
    player.sendRaw('not a message\n');
    player.tell({ event: 'time', time: 3 });
    player.tell({ event: 'state', path: FILE, link: null, time: 4 });
    await until((s) => s.playing.path === FILE);
  }));

test('passes on what Driftwave refuses, and lets go of one that talks nonsense', () =>
  withLink(async ({ link, until, start }) => {
    const player = await start();
    link.turn(true);
    await until((s) => s.connected);
    await link.ask('pause');
    await assert.rejects(link.ask('open', { path: '/nowhere.mp4' }), /No such file/);
    player.sendRaw('x'.repeat(70000));
    await until((s) => !s.connected);
  }));

test('the button says what can be done', () => {
  const names = ['driftwaveHeading', 'driftwaveHelp', 'canPlayThere'];
  const { driftwaveHeading, driftwaveHelp, canPlayThere } = load('link/driftwave-words.js', names);
  const has = (playing) => ({ on: true, connected: true, playing });
  const away = { on: true, connected: false, playing: null };
  assert.match(driftwaveHeading(away), /Looking/);
  assert.match(driftwaveHelp(away), /Editor link/);
  assert.strictEqual(driftwaveHeading(has({ path: FILE, name: 'clip.mp4' })), 'Driftwave has clip.mp4');
  assert.strictEqual(driftwaveHelp(has({ path: FILE, name: 'clip.mp4' })), '');
  assert.match(driftwaveHeading(has({ path: null, link: true })), /web/);
  assert.match(driftwaveHelp(has({ path: null, link: false })), /right-click/);
  assert.ok(canPlayThere(has({}), { kind: 'video' }));
  assert.ok(!canPlayThere(away, { kind: 'video' }));
  for (const m of [null, { kind: 'image' }, { kind: 'made' }, { kind: 'audio', missing: true }])
    assert.ok(!canPlayThere(has({}), m));
});
