'use strict';
// Names for places in the window, and pressing keys, for writing steps with.

const clip = (n) => `.tl-clip >> nth=${n}`;
const row = (name) => `#bin-list li:has-text("${name}")`;
const effect = (name) => `.lib-tile:has(span:text-is("${name}"))`;
const press =
  (...keys) =>
  async ({ key }) => {
    for (const k of keys) await key(k);
  };

module.exports = { clip, row, effect, press };
