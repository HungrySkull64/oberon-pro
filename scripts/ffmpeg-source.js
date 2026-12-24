'use strict';
/*
 * Downloads the FFmpeg source that belongs to the builds in a folder, and the scripts
 * it was built with, so that they can be attached to the release beside them. Each zip's FFmpeg-SOURCE.txt (written by
 * fetch-ffmpeg.js) says which source that is.
 *
 *   node scripts/ffmpeg-source.js FOLDER
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// The archives a SOURCE.txt names, as [{ url, file }]. Mac builds name no archive of
// their build scripts.
function sourcesOf(text) {
  const [source] = /https:\/\/github\.com\/FFmpeg\/FFmpeg\/archive\/\S+\.tar\.gz/.exec(text) || [];
  if (!source) throw new Error('No FFmpeg source archive is named in FFmpeg-SOURCE.txt');
  const [scripts] = /https:\/\/github\.com\/yt-dlp\/FFmpeg-Builds\/archive\/\S+\.tar\.gz/.exec(text) || [];
  const named = (kind, url) => ({ url, file: `FFmpeg-${kind}-${path.posix.basename(url)}` });
  return [named('source', source), ...(scripts ? [named('build-scripts', scripts)] : [])];
}

async function main(folder) {
  const zips = fs.readdirSync(folder).filter((f) => f.endsWith('.zip'));
  if (!zips.length) throw new Error(`No zips in ${folder}`);
  const files = new Map();
  for (const zip of zips) {
    const text = execFileSync('unzip', ['-p', path.join(folder, zip), '*/FFmpeg-SOURCE.txt'], { encoding: 'utf8' });
    for (const { url, file } of sourcesOf(text)) files.set(file, url);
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

module.exports = { sourcesOf };
