'use strict';
// Lint rules: ESLint's recommended set. Run with `npm run lint` (CI runs it too).
const js = require('@eslint/js');
const globals = require('globals');
const acorn = require('acorn');
const fs = require('fs');
const path = require('path');

// The window's scripts (src/app/**/*.js) share one global scope, so each may use
// names the others define. Collect those names.
const windowScripts = fs.readdirSync(path.join(__dirname, 'src/app'), { recursive: true })
  .filter((f) => f.endsWith('.js')).map((f) => `src/app/${f.replace(/\\/g, '/')}`);
const shared = {};
for (const f of windowScripts) {
  const ast = acorn.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'), { ecmaVersion: 'latest', sourceType: 'script' });
  for (const st of ast.body) {
    if (st.id?.name) shared[st.id.name] = 'writable';
    if (st.type === 'VariableDeclaration') for (const d of st.declarations) if (d.id.type === 'Identifier') shared[d.id.name] = 'writable';
  }
}

module.exports = [
  { ignores: ['dist/**', 'build/**', 'node_modules/**', 'engine/target/**'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['src/main.js', 'src/main/**/*.js', 'src/preload.js', 'scripts/**/*.js', 'test/**/*.js', 'eslint.config.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  // The preload runs in the window, so it has the browser's drawing tools too.
  { files: ['src/preload.js'], languageOptions: { globals: { ImageData: 'readonly' } } },
  {
    files: windowScripts,
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, module: 'readonly', ...shared } },
    rules: { 'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none' }], 'no-redeclare': 'off' },
  },
];
