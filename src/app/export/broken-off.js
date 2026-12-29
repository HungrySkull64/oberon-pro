'use strict';
// A finished video must not hide that a file ended too soon, as one that was only partly copied
// does: its picture then stands still. Notes that while a video is made, and says it afterwards.
// No page elements here (test/broken-off.test.js).
const BREAK_LEAST = 1; // seconds: many files have a little less picture than sound
const BREAKS_NAMED = 3;

const brokenOff = new Map(); // the name of a file -> the second its picture ended

// Media m's player was asked for the picture at media time s, which is decoded as far as it goes.
function notePictureEnd(m, player, s) {
  const end = player.pictureEnd?.() ?? Infinity;
  if (s > end + BREAK_LEAST) brokenOff.set(m.name, end);
}

function brokenOffText() {
  const all = [...brokenOff];
  const lines = all
    .slice(0, BREAKS_NAMED)
    .map(([name, end]) => `${name} has no more picture after ${clockText(end, 0)}, so it stands still from there.`);
  if (all.length > BREAKS_NAMED) lines.push(`So do ${all.length - BREAKS_NAMED} more.`);
  if (lines.length) lines.push('Was it copied completely?');
  return lines.join('\n');
}
