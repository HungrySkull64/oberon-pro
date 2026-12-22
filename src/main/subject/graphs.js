'use strict';
// Runs the four graphs of the subject model (scripts/subject-model/convert.py says what
// they are), on the graphics card where that works and on the processor otherwise.
const fs = require('fs');
const path = require('path');

const GRAPHS = ['look', 'pick', 'remember', 'follow'];
const CARD = process.platform === 'win32' ? 'dml' : null; // Windows' own way to any card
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

// { run(graph, inputs) -> outputs, on() -> 'card' or 'processor' }. Inputs and outputs are tensors by name.
function openGraphs(folder = modelFolder(), card = CARD) {
  if (!folder) throw new Error('The model that finds subjects is missing');
  const ort = require('onnxruntime-node');
  const open = { card: new Map(), processor: new Map() };
  const checked = new Set(); // graphs whose first answer from the card was right
  let on = card ? 'card' : 'processor';

  function session(where, graph) {
    if (!open[where].has(graph)) {
      // Leaves a core for the window.
      const threads = Math.max(1, Math.min(8, Math.ceil(require('os').cpus().length / 2)));
      const how =
        where === 'card'
          ? { executionProviders: [card], enableMemPattern: false, executionMode: 'sequential' }
          : { executionProviders: ['cpu'], intraOpNumThreads: threads };
      open[where].set(graph, ort.InferenceSession.create(path.join(folder, `${graph}.onnx`), how));
    }
    return open[where].get(graph);
  }

  const runOn = async (where, graph, inputs) => (await session(where, graph)).run(inputs);

  // Some drivers fail, and some quietly give nonsense: the first answer of each graph
  // is compared with the processor's, and one bad answer is the end of the card.
  async function run(graph, inputs) {
    if (on === 'processor') return runOn('processor', graph, inputs);
    try {
      const answer = await runOn('card', graph, inputs);
      if (checked.has(graph)) return answer;
      const right = await runOn('processor', graph, inputs);
      open.processor.delete(graph);
      if (alike(answer, right)) {
        checked.add(graph);
        return answer;
      }
      on = 'processor';
      return right;
    } catch {
      on = 'processor';
      return runOn('processor', graph, inputs);
    }
  }

  const tensor = (data, dims, type = 'float32') => new ort.Tensor(type, data, dims);
  return { run, tensor, on: () => on };
}

module.exports = { GRAPHS, alike, openGraphs };
