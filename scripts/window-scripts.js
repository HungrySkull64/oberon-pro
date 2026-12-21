'use strict';
// Reads the editor window's scripts (src/app/), for the health check and for lint.
// They are classic scripts sharing one global scope, so both need to know which
// file defines what.
const acorn = require('acorn');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');

const parse = (file) =>
  acorn.parse(fs.readFileSync(path.join(SRC, file), 'utf8'), {
    ecmaVersion: 'latest',
    sourceType: 'script',
    locations: true,
    allowHashBang: true,
  });

// Every JavaScript file in a folder of src/, as paths from src/.
const filesIn = (folder) =>
  fs
    .readdirSync(path.join(SRC, folder), { recursive: true })
    .filter((f) => f.endsWith('.js'))
    .map((f) => path.join(folder, f).replace(/\\/g, '/'));

// The window's scripts in the order index.html loads them.
function loadOrder() {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  return [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
}

// The names a pattern gives: `a`, `{ a, b: c }`, `[a, ...b]`.
function namesIn(pattern) {
  switch (pattern?.type) {
    case 'Identifier':
      return [pattern.name];
    case 'ObjectPattern':
      return pattern.properties.flatMap((p) => namesIn(p.value || p.argument));
    case 'ArrayPattern':
      return pattern.elements.flatMap(namesIn);
    case 'AssignmentPattern':
      return namesIn(pattern.left);
    case 'RestElement':
      return namesIn(pattern.argument);
    default:
      return [];
  }
}

// What a script defines for all the others: [{ name, kind, node }].
function topLevelNames(ast) {
  return ast.body.flatMap((st) => {
    if (st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration') {
      return [{ name: st.id.name, kind: 'function', node: st }];
    }
    if (st.type !== 'VariableDeclaration') return [];
    return st.declarations.flatMap((d) => namesIn(d.id).map((name) => ({ name, kind: st.kind, node: d })));
  });
}

module.exports = { SRC, parse, filesIn, loadOrder, topLevelNames };
