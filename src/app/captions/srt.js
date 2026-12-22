'use strict';
// Captions as an .srt file, which YouTube and most players read
// (test/captions.test.js). No page elements here.

// Seconds as 01:02:03,456.
function srtTime(seconds) {
  const ms = Math.round(seconds * 1000);
  const pad = (n, digits = 2) => String(n).padStart(digits, '0');
  const parts = [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60];
  return `${parts.map((n) => pad(n)).join(':')},${pad(ms % 1000, 3)}`;
}

// captions: [{ text, from, to }], in order.
const srtText = (captions) =>
  captions
    .filter((c) => c.text.trim())
    .map((c, i) => `${i + 1}\n${srtTime(c.from)} --> ${srtTime(c.to)}\n${c.text.trim().replace(/\n{2,}/g, '\n')}\n`)
    .join('\n');
