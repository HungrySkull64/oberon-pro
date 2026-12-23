'use strict';
// Speech recognition, in a process of its own so the window stays smooth. Runs the
// speech model that ships with the app, on this computer: nothing is sent
// anywhere. It is given { file, ffmpeg, model, library } and answers with
// { progress }, then { words: [{ text, from, to }] } or { error }.
const { spawn } = require('child_process');
const path = require('path');
const { inputArgs } = require('./ffmpeg');
const { cutPoint, wordsFrom } = require('./word-parts');

const RATE = 16000;
const LONGEST = 24 * RATE; // samples recognized in one go

function openRecognizer({ library, model }) {
  const { OfflineRecognizer } = require(library);
  return new OfflineRecognizer({
    featConfig: { sampleRate: RATE, featureDim: 80 },
    modelConfig: {
      nemoCtc: { model: path.join(model, 'model.int8.onnx') },
      tokens: path.join(model, 'tokens.txt'),
      numThreads: Math.max(1, Math.min(4, Math.floor(require('os').cpus().length / 2))),
      provider: 'cpu',
      debug: 0,
    },
  });
}

// The words in one part, which starts `at` samples into the file.
function hear(recognizer, samples, at) {
  const stream = recognizer.createStream();
  stream.acceptWaveform({ samples, sampleRate: RATE });
  recognizer.decode(stream);
  const { tokens, timestamps } = recognizer.getResult(stream);
  return wordsFrom(tokens, timestamps, at / RATE);
}

// The file's sound as it is decoded, in blocks of samples.
async function* soundOf({ file, ffmpeg }) {
  const args = ['-hide_banner', '-nostdin', '-loglevel', 'error', ...inputArgs(file), '-map', '0:a:0', '-vn', '-sn'];
  const proc = spawn(ffmpeg, [...args, '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], {
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  });
  const ended = new Promise((done, failed) => {
    proc.on('error', failed);
    proc.on('close', (code) => (code ? failed(new Error('The sound could not be read')) : done()));
  });
  ended.catch(() => {}); // reported by the await below
  let odd = Buffer.alloc(0); // half a sample left over
  for await (const chunk of proc.stdout) {
    const bytes = Buffer.concat([odd, chunk]);
    const block = new Float32Array(bytes.length >> 1);
    for (let i = 0; i < block.length; i++) block[i] = bytes.readInt16LE(2 * i) / 32768;
    odd = bytes.subarray(block.length * 2);
    yield block;
  }
  await ended;
}

async function readWords(job, progress) {
  const recognizer = openRecognizer(job);
  const words = [];
  let waiting = new Float32Array(0);
  let at = 0;
  const take = (n) => {
    words.push(...hear(recognizer, waiting.slice(0, n), at));
    waiting = waiting.slice(n);
    at += n;
    progress(at / RATE);
  };
  for await (const block of soundOf(job)) {
    const more = new Float32Array(waiting.length + block.length);
    more.set(waiting);
    more.set(block, waiting.length);
    waiting = more;
    while (waiting.length >= LONGEST) take(cutPoint(waiting.subarray(0, LONGEST), RATE));
  }
  if (waiting.length > RATE / 4) take(waiting.length);
  return words;
}

process.parentPort.once('message', async ({ data }) => {
  const say = (message) => process.parentPort.postMessage(message);
  try {
    say({ words: await readWords(data, (seconds) => say({ progress: seconds })) });
  } catch (e) {
    say({ error: e.message });
  }
});
