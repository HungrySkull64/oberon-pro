'use strict';
// Working with the Driftwave player, played here by a stand-in.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { fakeDriftwave } = require('../../fake-driftwave');
const { row } = require('./places');

const pick = async ({ click }, label) => click(`.menu-item:has-text("${label}")`);
const menuOf = (user, name) => user.click(row(name), { button: 'right' });
let player = null;

module.exports = [
  [
    'nothing about Driftwave shows until it is turned on',
    async (user) => {
      assert.ok(!(await user.page.isVisible('#driftwave-btn')));
      await menuOf(user, 'two.mp4');
      assert.strictEqual(await user.page.locator('.menu-item:has-text("Driftwave")').count(), 0);
      await user.key('Escape');
      await user.click('#project-btn');
      await pick(user, 'Connect to Driftwave');
      await user.wait(() => /Looking/.test(document.getElementById('driftwave-btn').title));
    },
  ],
  [
    'play a clip in Driftwave',
    async (user) => {
      const film = path.join(user.dir, 'film.mp4');
      fs.copyFileSync(path.join(user.dir, 'two.mp4'), film);
      const address = path.join(user.dir, 'config', 'Driftwave Media Player', 'editor-link.sock');
      player = await fakeDriftwave(address, { path: film, link: null, time: 1.5 });
      await user.wait(() => document.getElementById('driftwave-btn').title === 'Driftwave has film.mp4');
      await menuOf(user, 'two.mp4');
      await pick(user, 'Play in Driftwave');
      await user.wait(() => document.getElementById('hint').textContent === 'Playing two.mp4 in Driftwave');
      assert.deepStrictEqual(player.heard.at(-1), { cmd: 'open', path: path.join(user.dir, 'two.mp4'), at: 0 });
    },
  ],
  [
    'bring in what Driftwave is playing',
    async (user) => {
      await user.click('#driftwave-btn');
      await pick(user, 'Bring it in at this moment');
      await user.wait(() => window.__wavecut.src.m?.name === 'film.mp4' && window.__wavecut.src.time === 1.5);
      assert.strictEqual(player.heard.at(-1).cmd, 'pause');
    },
  ],
  [
    'disconnect from Driftwave',
    async (user) => {
      await user.click('#driftwave-btn');
      await pick(user, 'Disconnect');
      await user.wait(() => document.getElementById('driftwave-btn').hidden);
      await player.close();
    },
  ],
];
