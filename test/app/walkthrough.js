#!/usr/bin/env node
'use strict';
// Uses the real app the way a person would, with mouse and keys, and checks
// after every step that the edit is exactly what it was when these steps were
// recorded. It is what lets the code be reorganised without anything changing.
//
//   npm run test:app              compare with the recording
//   npm run test:app -- --update  record again, after changing behaviour on purpose
//   npm run test:app -- --keep DIR [--root APP]
//       also save the page and a picture of every step, to compare two versions
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { answerDialogs, openApp, readState, placeOn } = require('./harness');
const { ffmpegPath } = require('../../src/main/ffmpeg');
const steps = require('./steps');
const checkSafety = require('./safety');
const checkFirstTime = require('./first-time');

const RECORDING = path.join(__dirname, 'walkthrough.json');
const option = (name) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? null : process.argv[i + 1];
};
const keep = option('--keep');

// The words the steps are written in (see steps.js).
function hands({ app, page, dir, files }) {
  const at = async (place) => (typeof place === 'string' ? centerOf(page, place) : placeOn(page, ...place));
  const button = (selector) => page.locator(selector).first();
  return {
    page,
    app,
    dir,
    files,
    placeOn: (place) => placeOn(page, ...place),
    key: (combo) => page.keyboard.press(combo),
    click: (selector, options) => button(selector).click(options),
    doubleClick: (selector) => button(selector).dblclick(),
    choose: async (selector, value) => {
      await button(selector).selectOption(value);
    },
    type: async (selector, text) => {
      await button(selector).fill(text);
      await button(selector).press('Enter');
    },
    clickAt: async (place, holding) => {
      const { x, y } = await at(place);
      if (holding) await page.keyboard.down(holding);
      await page.mouse.click(x, y);
      if (holding) await page.keyboard.up(holding);
    },
    drag: async (from, to, holding) => {
      const a = await at(from);
      const b = await at(to);
      if (holding) await page.keyboard.down(holding);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
      await page.mouse.move(b.x, b.y, { steps: 4 });
      await page.mouse.up();
      if (holding) await page.keyboard.up(holding);
    },
    wait: (ready, arg) => page.waitForFunction(ready, arg, { timeout: 60000 }),
    answer: (answers) => answerDialogs(app, answers),
    saveExportTo: (file) => answerDialogs(app, { save: file }),
  };
}

async function centerOf(page, selector) {
  const target = page.locator(selector).first();
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error(`${selector} is not on screen`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// What an exported file holds, whatever the encoder made of it.
function describeFile(file) {
  const out = execFileSync(
    ffmpegPath(),
    ['-v', 'error', '-i', file, '-map', '0:v?', '-map', '0:a?', '-f', 'framecrc', '-'],
    { encoding: 'utf8', maxBuffer: 1e8 },
  );
  const lines = out.split('\n').filter((l) => l && !l.startsWith('#'));
  return { video: lines.filter((l) => l.startsWith('0,')).length, raw: out };
}

async function savePage({ page, dir }, name) {
  await page.evaluate(
    () =>
      new Promise((r) => {
        requestAnimationFrame(() => requestAnimationFrame(r));
      }),
  );
  await page.waitForTimeout(400); // let exact frames arrive and animations end
  fs.writeFileSync(
    path.join(keep, `${name}.html`),
    (await page.evaluate(() => document.body.outerHTML)).replaceAll(dir, 'DIR'),
  );
  await page.screenshot({ path: path.join(keep, `${name}.png`) });
}

async function walk() {
  const opened = await openApp({ root: option('--root') || undefined });
  const { page, errors } = opened;
  const seen = {};
  try {
    const user = hands(opened);
    for (const [name, step] of steps) {
      const file = await step(user).catch((e) => {
        throw new Error(`could not do "${name}"`, { cause: e });
      });
      seen[name] = await readState(page);
      assert.deepStrictEqual(errors, [], `the window reported an error at "${name}"`);
      if (typeof file === 'string') {
        const { video, raw } = describeFile(file);
        seen[name].frames = video;
        if (keep) fs.writeFileSync(path.join(keep, `${path.basename(file)}.crc`), raw);
      }
      if (keep) await savePage(opened, name.replace(/\W+/g, '-'));
    }
  } finally {
    await opened.close();
  }
  return seen;
}

(async () => {
  if (keep) fs.mkdirSync(keep, { recursive: true });
  const seen = JSON.parse(JSON.stringify(await walk()));
  await checkSafety();
  await checkFirstTime();
  if (process.argv.includes('--update')) {
    fs.writeFileSync(RECORDING, `${JSON.stringify(seen, null, 1)}\n`);
    console.log(`Recorded ${steps.length} steps`);
    return;
  }
  const recorded = JSON.parse(fs.readFileSync(RECORDING, 'utf8'));
  for (const [name] of steps)
    assert.deepStrictEqual(seen[name], recorded[name], `"${name}" no longer does what it did`);
  console.log(`✓ all ${steps.length} steps behave as recorded`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
