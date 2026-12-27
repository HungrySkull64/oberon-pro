'use strict';
// Makes a video filmed by a shaky hand, to steady in tests: 640 x 360, 30 frames a second,
// 30 frames of a blurry pattern with a white dot in the middle.
const { execFileSync } = require('child_process');
const { ffmpegPath } = require('../src/main/ffmpeg');

function makeShakyVideo(file) {
  const pattern = 'color=gray:s=100x60:r=30:d=1,noise=c0s=40:c0_seed=3,trim=end_frame=1,loop=-1:1,setpts=N/30/TB';
  const dot = 'drawbox=x=488:y=288:w=24:h=24:color=white:t=fill';
  const shaken = 'crop=640:360:180+8*sin(n*1.1):120+8*cos(n*1.7):exact=1';
  const picture = `${pattern},scale=1000:600:flags=bicubic,format=yuv444p,${dot},${shaken},trim=end_frame=30`;
  const args = ['-f', 'lavfi', '-i', picture, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '12', file];
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', ...args]);
}

module.exports = { makeShakyVideo };
