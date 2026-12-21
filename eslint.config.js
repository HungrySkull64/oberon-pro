'use strict';
// Lint rules: ESLint's recommended set. Run with `npm run lint` (CI runs it too).
const js = require('@eslint/js');
const globals = require('globals');
const { parse, filesIn, topLevelNames } = require('./scripts/window-scripts');

// The window's scripts share one global scope, so each may use names the others
// define. Collect those names.
const windowScripts = filesIn('app');
const shared = Object.fromEntries(
  windowScripts.flatMap((f) => topLevelNames(parse(f)).map(({ name }) => [name, 'writable'])),
);

// Files stay small enough to read in one go, and functions do one job. If one of
// these complains, split the file or name a step; don't raise the limit.
const readable = {
  'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
  'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
  'max-depth': ['error', 4],
  'max-params': ['error', 6],
  complexity: ['error', 15],
};

// Being split up at the moment; empty this list when that is done.
const notYetSplit = ['src/app/effects.js', 'src/app/fx/**/*.js'];

module.exports = [
  { ignores: ['dist/**', 'build/**', 'node_modules/**', 'engine/target/**'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  { files: ['**/*.js'], ignores: notYetSplit, rules: readable },
  {
    files: ['src/main.js', 'src/main/**/*.js', 'src/preload.js', 'scripts/**/*.js', 'test/**/*.js', 'eslint.config.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  // The walkthrough sends some of its functions into the app's window to run there.
  { files: ['test/app/**/*.js'], languageOptions: { globals: globals.browser } },
  // The preload runs in the window, so it has the browser's drawing tools too.
  { files: ['src/preload.js'], languageOptions: { globals: { ImageData: 'readonly' } } },
  {
    files: ['src/app/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, module: 'readonly', ...shared } },
    rules: { 'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none' }], 'no-redeclare': 'off' },
  },
];
