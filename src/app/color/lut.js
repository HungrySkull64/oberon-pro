'use strict';
// Looks from other software: .cube files, also called LUTs. Reading one, and packing
// it so it can be kept in a project. No page elements here (test/color.test.js);
// lut-shelf.js keeps the ones people have opened.
//
// A look here is { id, name, size: [w, h, d], text }. `text` is its colors as 16-bit
// red, green, blue, in base64. A 3D look says what every mix of red, green and blue
// becomes (w = h = d); a 1D one treats each of them by itself (h = d = 1).

const LUT_MOST = { 1: 65536, 3: 129 };
// Wider than a graphics card surely takes in one row, so longer 1D looks are thinned.
const LUT_LONGEST = 1024;

function readCube(text, name) {
  const found = { 1: 0, 3: 0, low: [0, 0, 0], high: [1, 1, 1], rows: [] };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const [word, ...rest] = line.split(/\s+/);
    const size = /^LUT_([13])D_SIZE$/i.exec(word);
    const range = /^LUT_[13]D_INPUT_RANGE$/i.test(word);
    if (size) found[size[1]] = +rest[0];
    else if (range) [found.low, found.high] = rest.slice(0, 2).map((v) => [+v, +v, +v]);
    else if (/^DOMAIN_MIN$/i.test(word)) found.low = rest.slice(0, 3).map(Number);
    else if (/^DOMAIN_MAX$/i.test(word)) found.high = rest.slice(0, 3).map(Number);
    else if (/^[-+.\d]/.test(word)) found.rows.push([+word, +rest[0], +rest[1]]);
  }
  checkCube(found);
  const kind = found[3] ? 3 : 1;
  const n = found[kind];
  return packLut(name, overWholeRange(found, n, kind));
}

function checkCube(found) {
  if (found[1] && found[3]) throw new Error("This look has two tables in one file, which WaveCut Pro can't read yet.");
  const kind = found[3] ? 3 : 1;
  const n = found[kind];
  if (!Number.isInteger(n) || n < 2 || n > LUT_MOST[kind]) throw new Error("This isn't a .cube look file.");
  const { rows, low, high } = found;
  if (rows.length !== (kind === 3 ? n ** 3 : n)) throw new Error('This look file is damaged: some of it is missing.');
  const good = (list) => list.length === 3 && list.every(Number.isFinite);
  if (![low, high, ...rows].every(good) || low.some((v, i) => v >= high[i]))
    throw new Error('This look file is damaged: some of it makes no sense.');
}

// The look for inputs from 0 to 1, whatever range its file was made for.
function overWholeRange({ rows, low, high }, n, kind) {
  const plain = low.every((v) => v === 0) && high.every((v) => v === 1);
  const steps = kind === 1 ? Math.min(n, LUT_LONGEST) : n;
  const size = kind === 3 ? [n, n, n] : [steps, 1, 1];
  if (plain && steps === n) return { size, rows };
  const along = (v, ch) => ((v - low[ch]) / (high[ch] - low[ch])) * (n - 1);
  const out = [];
  for (let i = 0; i < steps ** kind; i++) {
    if (kind === 1) {
      const v = i / (steps - 1);
      out.push([0, 1, 2].map((ch) => between3(rows, [n, 1, 1], [along(v, ch), 0, 0])[ch]));
    } else {
      const at = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
      out.push(
        between3(
          rows,
          size,
          at.map((k, ch) => along(k / (n - 1), ch)),
        ),
      );
    }
  }
  return { size, rows: out };
}

// The color at a place between the entries of a table.
function between3(rows, [w, h, d], at) {
  const [x, y, z] = [w, h, d].map((n, i) => Math.max(0, Math.min(n - 1, at[i])));
  const sum = [0, 0, 0];
  for (let corner = 0; corner < 8; corner++) {
    let share = 1;
    const [i, j, k] = [x, y, z].map((v, axis) => {
      const base = Math.floor(v);
      const up = (corner >> axis) & 1;
      share *= up ? v - base : 1 - (v - base);
      return base + up;
    });
    if (share > 0) rows[i + w * (j + h * k)].forEach((v, ch) => (sum[ch] += v * share));
  }
  return sum;
}

// ---------- Packing ----------

function packLut(name, { size, rows }) {
  const bytes = new Uint8Array(rows.length * 6);
  const view = new DataView(bytes.buffer);
  rows.flat().forEach((v, i) => view.setUint16(i * 2, Math.round(Math.max(0, Math.min(1, v)) * 65535), true));
  let raw = '';
  let sum = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) sum = Math.imul(sum ^ bytes[i], 0x01000193) >>> 0;
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  // The same look opened twice is the same look.
  return { id: `${sum.toString(16)}-${size.join('x')}`, name, size, text: btoa(raw) };
}

// Is this a look, as packLut makes them? (It may come from a damaged project.)
function isLut(x) {
  if (!x || typeof x.id !== 'string' || typeof x.name !== 'string' || typeof x.text !== 'string') return false;
  const { size } = x;
  if (!Array.isArray(size) || size.length !== 3 || !size.every((n) => Number.isInteger(n) && n >= 1)) return false;
  const bytes = size[0] * size[1] * size[2] * 6;
  return size[0] >= 2 && size[0] <= LUT_LONGEST && x.text.length === Math.ceil(bytes / 3) * 4;
}

// A look as a table for the graphics card.
function lutTable({ id, size, text }) {
  return {
    id: `lut|${id}`,
    size,
    data: () => {
      const raw = atob(text);
      const data = new Float32Array(size[0] * size[1] * size[2] * 4).fill(1);
      for (let i = 0; i < raw.length / 2; i++) {
        const v = (raw.charCodeAt(2 * i) + 256 * raw.charCodeAt(2 * i + 1)) / 65535;
        data[Math.floor(i / 3) * 4 + (i % 3)] = v;
      }
      return data;
    },
  };
}

// Without a look nothing changes; the library's picture shows a made-up one.
const NO_LUT = curveTable('none', (x) => [x / 100, x / 100, x / 100, 1]);
const SAMPLE_LUT = curveTable('sample', (x) => [x / 140, 0.08 + x / 120, 0.25 + x / 150, 1]);
