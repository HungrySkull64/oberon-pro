'use strict';
// Talks to the Driftwave player through its Editor link: a pipe on this computer
// with one JSON message per line (docs/editor-link.md in Driftwave's repository).
// WaveCut Pro only ever connects to it, so nothing here listens for other apps.
const net = require('net');
const path = require('path');

const MAX_LINE = 64 * 1024; // the longest line the link allows
const ANSWER_WITHIN = 6000; // ms; Driftwave itself gives up after 5 seconds

// Where Driftwave listens. `appData` is the folder apps keep their settings in.
function linkAddress(platform, user, appData) {
  if (platform === 'win32') return `\\\\.\\pipe\\driftwave-editor-link-${(user || 'user').replace(/[^\w.-]/g, '_')}`;
  return path.join(appData, 'Driftwave Media Player', 'editor-link.sock');
}

// What to keep of Driftwave's state: the file on this computer, or null for a
// web page or nothing, and where it is. Anything malformed counts as nothing.
function readPlayerState(msg) {
  const file = typeof msg.path === 'string' && path.isAbsolute(msg.path) ? msg.path : null;
  return {
    path: file,
    name: file && path.basename(file),
    link: typeof msg.link === 'string',
    time: Number.isFinite(msg.time) ? Math.max(0, msg.time) : 0,
  };
}

// Cuts what arrives into messages and gives each to `use`. False when a line is
// too long to be from Driftwave.
function lineReader(use) {
  let rest = '';
  return (chunk) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      let msg = null;
      try {
        msg = JSON.parse(line);
      } catch {
        /* not a message */
      }
      if (msg && typeof msg === 'object') use(msg);
    }
    return rest.length <= MAX_LINE;
  };
}

// A connection that gives every message to `hear`.
function openPipe(address, hear) {
  const pipe = net.connect(address);
  const read = lineReader(hear);
  pipe.setEncoding('utf8');
  pipe.on('data', (chunk) => {
    if (!read(chunk)) pipe.destroy();
  });
  pipe.on('error', () => {}); // 'close' always follows
  return pipe;
}

// The questions put to Driftwave that are still without an answer.
function openQuestions() {
  const waiting = new Map(); // message id -> { resolve, reject, late }
  let last = 0;
  const finish = (id) => {
    const w = waiting.get(id);
    if (w) clearTimeout(w.late);
    waiting.delete(id);
    return w;
  };
  return {
    // Gives `send` a new message id, and a promise of the answer to it.
    ask: (send) =>
      new Promise((resolve, reject) => {
        const id = ++last;
        const late = setTimeout(() => finish(id).reject(new Error("Driftwave didn't answer")), ANSWER_WITHIN);
        waiting.set(id, { resolve, reject, late });
        send(id);
      }),
    answer: (msg) => {
      const w = finish(msg.id);
      if (!w) return;
      if (msg.ok) w.resolve(msg);
      else w.reject(new Error(String(msg.error || 'Driftwave said no')));
    },
    giveUp: () => {
      for (const id of [...waiting.keys()]) finish(id).reject(new Error('Driftwave was closed'));
    },
  };
}

// Keeps a connection while it is on, trying again every `retry` ms until Driftwave
// is there. `tell` gets { on, connected, playing } whenever that changes.
function createDriftwaveLink({ address, tell, retry = 3000 }) {
  let on = false;
  let pipe = null;
  let timer = null;
  let playing = null; // from readPlayerState, or null while not connected
  const questions = openQuestions();
  const status = () => ({ on, connected: !!playing, playing });

  async function ask(cmd, args = {}) {
    if (!pipe) throw new Error("Driftwave isn't connected");
    return questions.ask((id) => pipe.write(`${JSON.stringify({ ...args, id, cmd })}\n`));
  }

  function setPlaying(msg) {
    const now = msg && readPlayerState(msg);
    const same = !!now === !!playing && now?.path === playing?.path && now?.link === playing?.link;
    playing = now;
    if (!same) tell(status());
  }

  function hear(msg) {
    if (msg.event === 'state' && playing) setPlaying(msg);
    questions.answer(msg);
  }

  function lost() {
    pipe = null;
    questions.giveUp();
    setPlaying(null);
    if (on) timer = setTimeout(connect, retry);
  }

  async function greet(mine) {
    try {
      await ask('hello');
      const state = await ask('state');
      if (pipe === mine) setPlaying(state);
    } catch {
      mine.destroy(); // not ready for us: try again later
    }
  }

  function connect() {
    const mine = openPipe(address, hear);
    pipe = mine;
    mine.on('connect', () => greet(mine));
    mine.on('close', () => {
      if (pipe === mine) lost();
    });
  }

  function turn(want) {
    if (want === on) return status();
    on = want;
    clearTimeout(timer);
    if (on) connect();
    else if (pipe) {
      const old = pipe;
      lost();
      old.destroy();
    }
    return status();
  }

  return { turn, status, ask };
}

module.exports = { createDriftwaveLink, linkAddress, readPlayerState };
