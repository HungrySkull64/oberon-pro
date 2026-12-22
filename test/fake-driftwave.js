'use strict';
// Stands in for the Driftwave player: listens at `address` and answers the way
// its Editor link does (docs/editor-link.md in Driftwave's repository). `heard`
// is every message it got, and `state` what it says it is playing.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

async function fakeDriftwave(address, state) {
  if (process.platform !== 'win32') fs.mkdirSync(path.dirname(address), { recursive: true });
  const heard = [];
  const clients = new Set();
  const player = { heard, state };
  const say = (client, msg) => client.write(`${JSON.stringify(msg)}\n`);
  const answer = (client, { id, ...msg }) => {
    heard.push(msg);
    if (msg.cmd === 'hello') return say(client, { id, ok: true, app: 'Driftwave Media Player', protocol: 1 });
    if (msg.cmd === 'state') return say(client, { ...player.state, id, ok: true });
    if (msg.cmd === 'open' && !fs.existsSync(msg.path)) return say(client, { id, ok: false, error: 'No such file' });
    return say(client, { id, ok: true });
  };
  const server = net.createServer((client) => {
    clients.add(client);
    client.on('error', () => {});
    client.on('close', () => clients.delete(client));
    let rest = '';
    client.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      for (const line of lines) answer(client, JSON.parse(line));
    });
  });
  await new Promise((done) => {
    server.listen(address, done);
  });
  // Sends an event to everyone, a few letters at a time as a pipe may.
  player.tell = (msg) => {
    const line = `${JSON.stringify(msg)}\n`;
    for (const c of clients) for (let i = 0; i < line.length; i += 7) c.write(line.slice(i, i + 7));
  };
  player.sendRaw = (text) => clients.forEach((c) => c.write(text));
  player.close = () =>
    new Promise((done) => {
      server.close(done);
      for (const c of clients) c.destroy();
    });
  return player;
}

module.exports = { fakeDriftwave };
