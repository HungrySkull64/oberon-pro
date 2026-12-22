'use strict';
// Makes a video of an orange ball that moves right over grey, to follow in tests:
// 640 x 360, 30 frames a second, 8 frames.
const { execFileSync } = require('child_process');
const { ffmpegPath } = require('../src/main/ffmpeg');

const BALL = { radius: 60, y: 180, x: (frame) => 160 + 20 * frame };

function makeBallVideo(file) {
  const inside = `lt(hypot(X-160-20*N,Y-180),60)`;
  const color = (ball, rest) => `'if(${inside},${ball},${rest})'`;
  const picture = `nullsrc=s=640x360:r=30:d=0.2667,format=gbrp,geq=r=${color(240, 90)}:g=${color(130, 95)}:b=${color(20, 100)}`;
  const args = ['-f', 'lavfi', '-i', picture, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '12', file];
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', ...args]);
}

module.exports = { BALL, makeBallVideo };
