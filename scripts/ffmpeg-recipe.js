'use strict';
// What the FFmpeg in the Windows and Linux apps is built from (build-ffmpeg.js), and
// what no FFmpeg we hand out may have in it.

const SOURCE = 'https://github.com/FFmpeg/FFmpeg';
const COMMIT = '60d0ee1d1e70062ced86e51c0c6253c60c02fb8a';
const FFMPEG = {
  commit: COMMIT,
  date: '2026-12-23', // when it was the newest (check-parts.js)
  version: `N-130654-g${COMMIT.slice(0, 10)}`,
  archive: `${SOURCE}/archive/${COMMIT}.tar.gz`,
};

// yt-dlp's build tools, with every library already built. The images are named by
// what is in them, so they can't change.
const IMAGES = 'ghcr.io/yt-dlp/ffmpeg-builds';
const SCRIPTS = 'https://github.com/yt-dlp/FFmpeg-Builds';
const TOOLS = {
  commit: '26f41ff99b1adcc7f3050ac599bf80200d1aa27c',
  images: {
    win32: `${IMAGES}/win64-gpl@sha256:a06c95e64425c68646ff2b40ee990e8294253c1087183bc76493e0e0c583b170`,
    linux: `${IMAGES}/linux64-gpl@sha256:634740352ea447a11f8deec45276a3b2ba911777397437febbd2feb5e18e3263`,
  },
};

const LEFT_OUT = ['--disable-libdvdnav', '--disable-libdvdread', '--disable-libbluray'];

// What makes this FFmpeg one we may not hand out, or null. `program` is its bytes.
function forbidden(program) {
  if (program.includes('dvdcss')) return 'it can unlock copy-protected DVDs (libdvdcss)';
  if (program.includes('--enable-nonfree')) return 'its license forbids sharing it (built with --enable-nonfree)';
  if (!program.includes('--enable-gpl')) return "it isn't the GPL build the notices describe";
  return null;
}

const sourceText = (system) => `FFmpeg included with WaveCut Pro (${system}-x64)

Version: ${FFMPEG.version}
Licence: GNU General Public License v3 (see LICENSE.txt next to this file).

Built by HungrySkullMedia from FFmpeg's unchanged source, with the build tools of
${SCRIPTS}, leaving out the DVD and Blu-ray parts:
${LEFT_OUT.join(' ')}
The build script is scripts/build-ffmpeg.js in https://github.com/HungrySkull64/wavecut-pro

FFmpeg source for this exact version: ${SOURCE}/tree/${FFMPEG.commit}
Source archive: ${FFMPEG.archive}
Build scripts: ${SCRIPTS}/tree/${TOOLS.commit}
They name the address and exact version of every library built into it (in scripts.d).
Build scripts archive: ${SCRIPTS}/archive/${TOOLS.commit}.tar.gz
Copies are also attached to each WaveCut Pro release on GitHub:
https://github.com/HungrySkull64/wavecut-pro/releases
`;

module.exports = { FFMPEG, TOOLS, LEFT_OUT, forbidden, sourceText };
