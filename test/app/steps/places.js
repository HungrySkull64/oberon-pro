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

// Where the top left corner of each panel's group is, by the title on its tab.
const panelPlaces = (page, titles = ['Effects', 'Adjust', 'Preview', 'Media', 'Timeline']) =>
  page.evaluate(
    (all) =>
      all.map((title) => {
        const tab = [...document.querySelectorAll('.dock-tab')].find((b) => b.textContent === title);
        const { x, y } = tab.closest('.dock-group').getBoundingClientRect();
        return [title, ...[x, y].map(Math.round)];
      }),
    titles,
  );

module.exports = { clip, row, effect, press, panelPlaces };
