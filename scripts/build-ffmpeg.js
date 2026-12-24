'use strict';
/*
 * Builds the FFmpeg that ships in the Windows and Linux apps into build/ffmpeg-<system>/.
 * It is made with yt-dlp's build tools (https://github.com/yt-dlp/FFmpeg-Builds), but
 * without their DVD and Blu-ray parts: those can unlock copy-protected discs, which
 * WaveCut Pro must not hand out. FFmpeg's own source is used as it is.
 *
 *   node scripts/build-ffmpeg.js win32|linux        (needs Docker; takes about 10 minutes)
 *
 * FFMPEG and TOOLS below say exactly what goes in. To move to a newer FFmpeg, change
 * them together: a tools image, and the commit of the build scripts it was made from.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FFMPEG, TOOLS, LEFT_OUT, sourceText } = require('./ffmpeg-recipe');

// Runs inside the tools image, which sets the variables. It goes the way of build.sh in
// yt-dlp's repository.
const STEPS = `
set -e
mkdir /tmp/ffmpeg && cd /tmp/ffmpeg
tar -xzf /in/ffmpeg.tar.gz --strip-components=1
./configure --prefix=/tmp/out --pkg-config-flags=--static $FFBUILD_TARGET_FLAGS $FF_CONFIGURE \\
  --extra-cflags="$FF_CFLAGS" --extra-cxxflags="$FF_CXXFLAGS" --extra-libs="$FF_LIBS" \\
  --extra-ldflags="$FF_LDFLAGS" --extra-ldexeflags="$FF_LDEXEFLAGS" \\
  --cc="$CC" --cxx="$CXX" --ar="$AR" --ranlib="$RANLIB" --nm="$NM" \\
  --disable-doc --disable-ffplay --disable-ffprobe ${LEFT_OUT.join(' ')} || { tail -50 ffbuild/config.log; exit 1; }
make -j$(nproc)
make install
cp /tmp/out/bin/ffmpeg* /out/
cp COPYING.GPLv3 /out/LICENSE.txt
`;

async function main(system) {
  if (!TOOLS.images[system]) throw new Error('Say which system: node scripts/build-ffmpeg.js win32|linux');
  const out = path.join(__dirname, '..', 'build', `ffmpeg-${system}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ffmpeg-source-'));
  const res = await fetch(FFMPEG.archive);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${FFMPEG.archive}`);
  fs.writeFileSync(path.join(tmp, 'ffmpeg.tar.gz'), Buffer.from(await res.arrayBuffer()));
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const folders = ['-v', `${tmp}:/in:ro`, '-v', `${out}:/out`];
  const args = ['run', '--rm', '--network=none', ...folders, TOOLS.images[system], 'bash', '-c', STEPS];
  execFileSync('docker', args, { stdio: 'inherit' });
  fs.writeFileSync(path.join(out, 'SOURCE.txt'), sourceText(system));
  fs.writeFileSync(path.join(out, 'TARGET'), `${system}-x64`);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`FFmpeg built in ${path.relative(process.cwd(), out)}`);
}

main(process.argv[2]).catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
