'use strict';
// Exporting from a step: with these settings, to a file in the test's own folder.
const path = require('node:path');

const exportTo =
  (file, settings, range = 'marks') =>
  async ({ page, dir, key, choose, click, wait, saveExportTo }) => {
    const out = path.join(dir, file);
    // Only half a second of the edit: effects are slow without a graphics card.
    for (const k of [
      'Shift+Digit4',
      'Home',
      'Shift+ArrowRight',
      'i',
      'Shift+ArrowRight',
      'Shift+ArrowRight',
      'Shift+ArrowRight',
      'o',
    ])
      await key(k);
    await key('Control+m');
    await click(`.ex-range:has([value="${range}"])`);
    for (const [name, value] of Object.entries(settings)) await choose(`#ex-${name}`, value);
    await saveExportTo(out);
    await click('#ex-go');
    await wait(() => ['done', 'failed'].includes(document.getElementById('export').dataset.stage));
    const trouble = await page.textContent('#ex-error');
    if (trouble) throw new Error(trouble);
    await click('.ex-stage:visible .ex-close');
    return out;
  };

module.exports = { exportTo };
