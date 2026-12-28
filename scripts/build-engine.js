'use strict';
// Builds the Rust engine and copies it next to the app as engine/oberon_engine.node,
// the file Node and Electron load, on Windows with engine/oberon-reader.exe. Run with --debug for a faster, unoptimised build.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const debug = process.argv.includes('--debug');
const engineDir = path.join(__dirname, '..', 'engine');
const args = ['build', '-p', 'oberon-node'];
// The program that seals FFmpeg off for the app process.
const reader = process.platform === 'win32' ? 'oberon-reader.exe' : null;
if (reader) args.push('-p', 'oberon-core');
if (!debug) args.push('--release');
execFileSync('cargo', args, { cwd: engineDir, stdio: 'inherit' });

const libName = { win32: 'oberon_node.dll', darwin: 'liboberon_node.dylib' }[process.platform] || 'liboberon_node.so';
const built = path.join(engineDir, 'target', debug ? 'debug' : 'release', libName);
const out = path.join(engineDir, 'oberon_engine.node');
fs.copyFileSync(built, out);
if (reader) fs.copyFileSync(path.join(path.dirname(built), reader), path.join(engineDir, reader));
console.log(`Engine ready: ${path.relative(process.cwd(), out)}`);
