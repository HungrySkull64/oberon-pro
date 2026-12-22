'use strict';
// Downloads the speech model that ships with Wave Cut Pro (it runs on the user's own
// computer), checks it against a known SHA-256, and unpacks it into build/speech/
// with a note on who made it and its license.
//
//   node scripts/fetch-speech.js [--force]
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const NAME = 'sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8';
const URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${NAME}.tar.bz2`;
const SHA256 = {
  'model.int8.onnx': '9177a9146cf32ee0cc8152276ef95116f312018d316be37ccf57f7efea81fc1a',
  'tokens.txt': '450e56bd2f036fe5b6aa821865838cc5aa9d8b0106134ce9a9ba0664abe6cd10',
};
const OUT = path.join(__dirname, '..', 'build', 'speech');

const NOTICE = `Speech model included with Wave Cut Pro

Parakeet TDT-CTC 110M (English), by NVIDIA and Suno.ai
https://huggingface.co/nvidia/parakeet-tdt_ctc-110m
License: Creative Commons Attribution 4.0 (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/legalcode

Changed from the original: converted to ONNX and made smaller (int8) by the
sherpa-onnx project. Wave Cut Pro uses that conversion as it is:
${URL}
`;

const shaOf = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const isRight = (dir) =>
  Object.entries(SHA256).every(([f, sha]) => fs.existsSync(path.join(dir, f)) && shaOf(path.join(dir, f)) === sha);

async function main() {
  if (!process.argv.includes('--force') && isRight(OUT)) {
    console.log('Speech model already in build/speech (use --force to refresh)');
    return;
  }
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${URL}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-'));
  // Run from the folder, by bare name: tar on Windows trips over C:\ paths.
  fs.writeFileSync(path.join(tmp, 'model.tar.bz2'), Buffer.from(await res.arrayBuffer()));
  execFileSync('tar', ['-xjf', 'model.tar.bz2'], { cwd: tmp });
  if (!isRight(path.join(tmp, NAME))) throw new Error('Speech model checksum mismatch');
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of Object.keys(SHA256)) fs.copyFileSync(path.join(tmp, NAME, f), path.join(OUT, f));
  fs.writeFileSync(path.join(OUT, 'LICENSE.txt'), NOTICE);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('Speech model ready in build/speech');
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
