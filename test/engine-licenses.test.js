'use strict';
// Checks whose licenses go along with the engine (scripts/engine-licenses.js).
const test = require('node:test');
const assert = require('node:assert');
const { partsOf, licenseFiles } = require('../scripts/engine-licenses');

test('every part in the engine is listed, but not what only builds it', () => {
  const part = (name, source = 'crates.io') => ({ id: name, name, source });
  const uses = (id, ...deps) => ({ id, deps: deps.map(([pkg, kind]) => ({ pkg, dep_kinds: [{ kind }] })) });
  const found = partsOf({
    packages: [part('engine', null), part('regex'), part('memchr'), part('builder'), part('tester')],
    resolve: {
      nodes: [
        uses('engine', ['regex', null], ['builder', 'build'], ['tester', 'dev']),
        uses('regex', ['memchr', null]),
        uses('memchr'),
        uses('builder'),
        uses('tester'),
      ],
    },
  });
  assert.deepStrictEqual(
    found.map((p) => p.name),
    ['memchr', 'regex'],
  );
});

test('license texts are found under their usual names', () => {
  const names = ['src', 'license-mit', 'LICENSE-APACHE', 'COPYING', 'UNLICENSE', 'README.md'];
  assert.deepStrictEqual(licenseFiles(names), ['COPYING', 'LICENSE-APACHE', 'UNLICENSE', 'license-mit']);
});
