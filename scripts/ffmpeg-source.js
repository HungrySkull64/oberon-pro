'use strict';
/*
 * Downloads the FFmpeg source that belongs to the builds in a folder, so that it can
 * be attached to the release beside them. Each zip's FFmpeg-SOURCE.txt (written by
 * fetch-ffmpeg.js) says which source that is.
 *
 *   node scripts/ffmpeg-source.js FOLDER
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// The source archive a SOURCE.txt names: { url, file }.
function sourceOf(text) {
  const [url] = /https:\/\/github\.com\/FFmpeg\/FFmpeg\/archive\/\S+\.tar\.gz/.exec(text) || [];
  if (!url) throw new Error('No FFmpeg source archive is named in FFmpeg-SOURCE.txt');
  return { url, file: `FFmpeg-source-${path.posix.basename(url)}` };
}

async function main(folder) {
  const zips = fs.readdirSync(folder).filter((f) => f.endsWith('.zip'));
  if (!zips.length) throw new Error(`No zips in ${folder}`);
  const files = new Map();
  for (const zip of zips) {
    const text = execFileSync('unzip', ['-p', path.join(folder, zip), '*/FFmpeg-SOURCE.txt'], { encoding: 'utf8' });
    const { url, file } = sourceOf(text);
    files.set(file, url);
  }
  for (const [file, url] of files) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    fs.writeFileSync(path.join(folder, file), Buffer.from(await res.arrayBuffer()));
    console.log(`${file} from ${url}`);
  }
}

if (require.main === module) {
  main(process.argv[2]).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { sourceOf };
