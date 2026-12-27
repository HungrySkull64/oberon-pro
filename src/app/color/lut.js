'use strict';
// Looks from other software: .cube files, also called LUTs, packed so that they can be
// kept in a project. No page elements here (test/color.test.js);
// lut-shelf.js keeps the ones people have opened.
//
// A look here is { id, name, size: [w, h, d], text }. `text` is its colors as 16-bit
// red, green, blue, in base64. A 3D look says what every mix of red, green and blue
// becomes (w = h = d); a 1D one treats each of them by itself (h = d = 1).

// Wider than a graphics card surely takes in one row, so the engine thins longer 1D looks.
const LUT_LONGEST = 1024;

// The look in the bytes of a .cube file. The engine reads it (engine/core/src/look.rs).
const readCube = async (bytes, name) => ({ ...(await ob.readLook(bytes)), name });

// Is this a look, as the engine packs them? (It may come from a damaged project.)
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
