'use strict';
// What the window may not do, whatever ends up in it (src/main/guard.js, src/preload.js).
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');

const OUTLINES = 32 * 256 * 256; // levels in a part (engine/core/src/outlines/)

// A web server on this computer that counts who comes by.
async function startServer() {
  const server = http.createServer((ask, answer) => {
    server.visits++;
    answer.end();
  });
  server.visits = 0;
  await new Promise((done) => {
    server.listen(0, '127.0.0.1', done);
  });
  return server;
}

module.exports = [
  [
    'the window stays on its page and off the internet',
    async ({ app, page }) => {
      const server = await startServer();
      const address = `http://127.0.0.1:${server.address().port}/`;
      try {
        const opened = await page.evaluate((url) => !!window.open(url), address);
        assert.strictEqual(opened, false);
        await page.evaluate((url) => {
          window.location.href = url;
        }, address);
        // From the app process, so that the page's own rules aren't what stops it.
        const online = await app.evaluate(
          ({ BrowserWindow }, url) =>
            BrowserWindow.getAllWindows()[0]
              .webContents.session.fetch(url)
              .then(
                () => true,
                () => false,
              ),
          address,
        );
        assert.strictEqual(online, false);
        await page.waitForTimeout(300);
        assert.match(page.url(), /index\.html$/);
        // The spelling check would fetch its dictionaries.
        const spelling = await app.evaluate(({ session }) => session.defaultSession.isSpellCheckerEnabled());
        assert.strictEqual(spelling, false);
        assert.strictEqual(server.visits, 0);
      } finally {
        server.close();
      }
    },
  ],
  [
    'the window looks for nothing on other computers',
    async ({ app, page, wait }) => {
      await app.evaluate(({ session }) => {
        globalThis.stopped = [];
        const note = ({ url, error }) => globalThis.stopped.push([url, error]);
        session.defaultSession.webRequest.onErrorOccurred({ urls: ['file://*/*'] }, note);
      });
      const address = 'file://not-a-computer.invalid/share/a.png';
      await page.evaluate((from) => {
        const picture = new Image();
        picture.onerror = () => {
          window.gaveUp = true;
        };
        picture.src = from;
      }, address);
      await wait(() => window.gaveUp);
      const stopped = await app.evaluate(({ session }) => {
        session.defaultSession.webRequest.onErrorOccurred(null);
        return globalThis.stopped;
      });
      assert.deepStrictEqual(stopped, [[address, 'net::ERR_BLOCKED_BY_CLIENT']]);
    },
  ],
  [
    'the window writes no files but its own',
    async ({ page, dir }) => {
      const file = path.join(dir, 'not-asked-for.oberon');
      const refused = await page.evaluate(async (f) => {
        const { oberon } = window;
        const options = { output: f, format: 'wav', quality: 'high', width: 2, height: 2, fpsNum: 1, fpsDen: 1 };
        const tries = [
          () => oberon.createSoundFile(f),
          () => oberon.createExporter({ ...options, audio: f, audioRate: 48000 }),
          () => oberon.prepared.write({ output: f, width: 2, height: 2, fpsNum: 1, fpsDen: 1 }),
          () => oberon.project.write(f, { media: [] }),
          () => oberon.collect.start(f, 'copy', { media: [] }),
        ];
        const said = [];
        for (const t of tries) {
          try {
            await t();
            said.push('done');
          } catch {
            said.push('refused');
          }
        }
        return said;
      }, file);
      assert.deepStrictEqual(refused, Array(5).fill('refused'));
      assert.ok(!fs.existsSync(file));
    },
  ],
  [
    'damaged or oversized packed data gives nothing',
    async ({ page }) => {
      const sizes = await page.evaluate(
        (huge) => {
          const { read, write } = window.oberon.outlines;
          const good = write({ part: null, from: 0, to: 0 }, [], new Uint8Array(0));
          return [good, huge, 'not packed'].map((part) => read(part)?.length ?? 0);
        },
        zlib.deflateSync(Buffer.alloc(5e7)).toString('base64'),
      );
      assert.deepStrictEqual(sizes, [OUTLINES, 0, 0]);
    },
  ],
];
