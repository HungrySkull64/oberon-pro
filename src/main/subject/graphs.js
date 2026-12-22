'use strict';
// Runs the four graphs of the subject model (scripts/subject-model/convert.py says what
// they are), on the graphics card where that works and on the processor otherwise.
const fs = require('fs');
const path = require('path');

const GRAPHS = ['look', 'pick', 'remember', 'follow'];
const CARD = process.platform === 'win32' ? 'dml' : null; // Windows' own way to any card
const CARDS_TRIED = 2;
const ALIKE = 0.1; // how far a card's answers may be off, as a share

// The models are in the resources folder of a packaged app, and in models/ in development.
function modelFolder() {
  const folders = [
    process.resourcesPath && path.join(process.resourcesPath, 'subject'),
    path.join(__dirname, '..', '..', '..', 'models', 'subject'),
  ];
  return folders.find((f) => f && fs.existsSync(path.join(f, 'look.onnx'))) || null;
}

// Do two answers of the same graph say the same?
function alike(a, b) {
  return Object.keys(b).every((name) => {
    const [x, y] = [a[name].data, b[name].data];
    let [off, size] = [0, 1e-6];
    for (let i = 0; i < y.length; i++) {
      off += Math.abs(x[i] - y[i]);
      size += Math.abs(y[i]);
    }
    return off / size < ALIKE; // false for NaN too
  });
}

// Leaves a core for the window. On larger computers half of the "cores" are often only
// second threads of the others, which don't help.
const threadsFor = (cores) => Math.max(1, Math.min(cores - 1, 4), Math.min(8, Math.ceil(cores / 2)));

const onProcessor = () => ({
  executionProviders: ['cpu'],
  intraOpNumThreads: threadsFor(require('os').cpus().length),
});
const onCard = (name, deviceId) => ({
  executionProviders: [{ name, deviceId }],
  enableMemPattern: false,
  executionMode: 'sequential',
});

// The fastest of [{ where, answer, ms }] whose answer is right; the first is always right.
function fastestRight(tries) {
  const right = tries.filter((t) => t === tries[0] || alike(t.answer, tries[0].answer));
  return right.reduce((a, b) => (b.ms < a.ms ? b : a));
}

// { run(graph, inputs) -> outputs, on() -> 'card' or 'processor' }. Inputs and outputs are
// tensors by name.
function openGraphs(folder = modelFolder(), card = CARD) {
  if (!folder) throw new Error('The model that finds subjects is missing');
  const ort = require('onnxruntime-node');
  const processor = { on: 'processor', how: onProcessor(), open: new Map() };
  const checked = new Set(); // graphs whose first answer from the card was right
  let chosen = card ? null : processor;

  function session({ how, open }, graph) {
    if (!open.has(graph)) open.set(graph, ort.InferenceSession.create(path.join(folder, `${graph}.onnx`), how));
    return open.get(graph);
  }
  const runOn = async (where, graph, inputs) => (await session(where, graph)).run(inputs);

  // The second time counts: the first includes getting ready.
  async function tryOn(where, graph, inputs) {
    await runOn(where, graph, inputs);
    const start = performance.now();
    return { where, answer: await runOn(where, graph, inputs), ms: performance.now() - start };
  }

  // Laptops often have two cards with the slow one first, and some cards are slower than
  // the processor: the first question is put to all of them.
  async function choose(graph, inputs) {
    const tries = [await tryOn(processor, graph, inputs)];
    for (let id = 0; id < CARDS_TRIED; id++) {
      const where = { on: 'card', how: onCard(card, id), open: new Map() };
      tries.push(
        ...(await tryOn(where, graph, inputs).then(
          (t) => [t],
          () => [],
        )),
      );
    }
    const best = fastestRight(tries);
    chosen = best.where;
    checked.add(graph);
    if (chosen !== processor) processor.open.clear();
    return best.answer;
  }

  // Some drivers fail, and some quietly give nonsense: the first answer of each graph
  // is compared with the processor's, and one bad answer is the end of the card.
  async function run(graph, inputs) {
    if (!chosen) return choose(graph, inputs);
    if (chosen === processor) return runOn(processor, graph, inputs);
    try {
      const answer = await runOn(chosen, graph, inputs);
      if (checked.has(graph)) return answer;
      const right = await runOn(processor, graph, inputs);
      processor.open.delete(graph);
      if (alike(answer, right)) {
        checked.add(graph);
        return answer;
      }
      chosen = processor;
      return right;
    } catch {
      chosen = processor;
      return runOn(processor, graph, inputs);
    }
  }

  const tensor = (data, dims, type = 'float32') => new ort.Tensor(type, data, dims);
  return { run, tensor, on: () => chosen?.on };
}

module.exports = { GRAPHS, alike, fastestRight, openGraphs, threadsFor };
