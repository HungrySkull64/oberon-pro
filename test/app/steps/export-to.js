'use strict';
// Exporting from a step: with these settings, to the test's own folder. Gives the
// file the app says it made.

const exportTo =
  (name, settings, range = 'marks') =>
  async ({ page, dir, key, choose, click, wait, answer }) => {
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
    for (const [what, value] of Object.entries(settings)) await choose(`#ex-${what}`, value);
    await page.locator('#ex-name').fill(name);
    await answer({ open: dir });
    await click('#ex-pick');
    await wait((d) => document.getElementById('ex-folder').textContent === d, dir);
    await click('#ex-go');
    await wait(() => ['done', 'failed'].includes(document.getElementById('export').dataset.stage));
    const trouble = await page.textContent('#ex-error');
    if (trouble) throw new Error(trouble);
    const out = await page.getAttribute('#ex-result', 'title');
    await click('.ex-stage:visible .ex-close');
    return out;
  };

module.exports = { exportTo };
