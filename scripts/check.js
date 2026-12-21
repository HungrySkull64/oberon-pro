#!/usr/bin/env node
/**
 * Quick health check, run by `npm run check` and by CI before every build:
 *  1. every JavaScript file in src/ parses, and index.html loads every window script;
 *  2. the window's scripts (loaded one after another by index.html, sharing one
 *     global scope) never use, while loading, something a LATER file defines.
 *     That mistake only shows up as a blank or half-working window at runtime.
 *  3. no two window scripts declare the same top-level name, and none reuses a
 *     name the preload puts on window (e.g. `wavecut`): either one stops the
 *     whole script from loading, and the editor freezes or goes blank.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { SRC, parse, filesIn, loadOrder, topLevelNames } = require('./window-scripts');

const problems = [];

// ---------- 1. Every file parses and is loaded ----------

function checkFiles(loaded) {
  for (const file of filesIn('.')) {
    try {
      parse(file);
    } catch (e) {
      problems.push(`${file}: ${e.message}`);
    }
  }
  for (const file of filesIn('app')) {
    if (!loaded.includes(file)) problems.push(`${file} is not in index.html, so it never runs`);
  }
  for (const file of loaded) {
    if (!fs.existsSync(path.join(SRC, file))) problems.push(`index.html loads ${file}, which does not exist`);
  }
}

// ---------- 2. Names are only declared once ----------

function preloadNames() {
  const preload = fs.readFileSync(path.join(SRC, 'preload.js'), 'utf8');
  return [...preload.matchAll(/exposeInMainWorld\(\s*['"](\w+)['"]/g)].map((m) => m[1]);
}

// name -> { file (its place in the load order), kind, node }
function collectNames(files, asts) {
  const names = new Map();
  const taken = preloadNames();
  asts.forEach((ast, file) => {
    for (const { name, kind, node } of topLevelNames(ast)) {
      const other = names.get(name);
      if (other) problems.push(`${files[file]} declares ${name}, already declared in ${files[other.file]}`);
      if (taken.includes(name)) {
        problems.push(`${files[file]} declares ${name}, which the preload already puts on window (rename it)`);
      }
      names.set(name, { file, kind, node });
    }
  });
  return names;
}

// ---------- 3. Nothing is used before it is loaded ----------

const isFunction = (n) => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n?.type);

// Is this name only a label (a.name, { name: 1 }, const name), not a use of it?
function isLabel(parent, key) {
  if (parent?.type === 'MemberExpression') return key === 'property' && !parent.computed;
  if (parent?.type === 'Property') return key === 'key' && !parent.computed;
  return parent?.type === 'VariableDeclarator' && key === 'id';
}

function childrenOf(node) {
  return Object.entries(node).flatMap(([key, v]) =>
    [v].flat().flatMap((child) => (typeof child?.type === 'string' ? [{ child, key }] : [])),
  );
}

// Names used right away by `node` (not inside functions that run later), and the
// functions it calls.
function usedNow(node) {
  const names = [];
  const calls = [];
  const visit = (n, parent, key) => {
    if (isFunction(n) && n !== node) return;
    if (n.type === 'Identifier' && !isLabel(parent, key)) names.push(n.name);
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier') calls.push(n.callee.name);
    for (const { child, key: k } of childrenOf(n)) {
      if (!(n === node && isFunction(n) && k === 'id')) visit(child, n, k);
    }
  };
  visit(node, null, null);
  return { names, calls };
}

// Follows one statement, and every function it calls while loading.
function checkStatement(st, file, files, names) {
  const followed = new Set();
  const queue = [{ node: st, via: [] }];
  while (queue.length) {
    const { node, via } = queue.shift();
    const used = usedNow(node);
    for (const name of used.names) {
      const def = names.get(name);
      if (!def || def.file <= file) continue;
      const route = via.length ? ` (via ${via.join(' > ')})` : '';
      const where = `${files[file]}:${st.loc.start.line}`;
      problems.push(`${where} uses ${name} from ${files[def.file]}, which loads later${route}`);
    }
    for (const call of used.calls) {
      const def = names.get(call);
      if (def?.kind !== 'function' || def.file > file || followed.has(call)) continue;
      followed.add(call);
      queue.push({ node: def.node, via: [...via, call] });
    }
  }
}

// ---------- Run ----------

const files = loadOrder();
checkFiles(files);
if (!problems.length) {
  const asts = files.map(parse);
  const names = collectNames(files, asts);
  asts.forEach((ast, file) => {
    for (const st of ast.body) if (st.type !== 'FunctionDeclaration') checkStatement(st, file, files, names);
  });
}
for (const p of problems) console.error(`✗ ${p}`);
if (problems.length) process.exit(1);
console.log(`✓ ${filesIn('.').length} files parse; ${files.length} window scripts load in a safe order`);
