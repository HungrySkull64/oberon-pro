'use strict';
// Captions as an .srt file, which YouTube and most players read: writing one, and reading
// one from anywhere, so nothing in it is trusted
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

// ---------- Reading ----------

// The letters of a file: older ones are often not in UTF-8.
function captionFileText(bytes) {
  const as = (name, strict) => new TextDecoder(name, { fatal: strict }).decode(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return as('utf-16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return as('utf-16be');
  try {
    return as('utf-8', true);
  } catch {
    return as('windows-1252');
  }
}

const SRT_MOMENT = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})(?:[,.](\d{1,3}))?`;
const SRT_TIMES = new RegExp(String.raw`^\s*${SRT_MOMENT}\s*-->\s*${SRT_MOMENT}(?:\s|$)`);
// Marks for slanted letters, colors and places, which the captions' own style is for.
const SRT_MARKS = /<\/?(?:b|i|u|s|font)(?:\s[^<>]*)?>|\{\\[^{}]*\}/gi;

const srtSeconds = ([h = 0, m, s, part = '']) => h * 3600 + m * 60 + +s + part.padEnd(3, '0') / 1000;

// The lines of one caption as its text. They were broken for other letters than these, so
// they are joined, except where someone else starts to talk ("- Hi").
const srtWords = (lines) =>
  lines
    .map((l) => l.replace(SRT_MARKS, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .reduce((text, l) => (text ? `${text}${/^[-–—]/.test(l) ? '\n' : ' '}${l}` : l), '');

// What an .srt file says: [{ text, from, to }], in order.
function srtCues(file) {
  const lines = file.split(/\r\n?|\n/);
  const starts = lines.flatMap((l, i) => (SRT_TIMES.test(l) ? [i] : []));
  const isNumber = (i) => /^\s*\d+\s*$/.test(lines[i] ?? '');
  const numbered = starts.length > 0 && isNumber(starts[0] - 1);
  const cues = starts.map((at, i) => {
    const times = lines[at].match(SRT_TIMES).slice(1);
    const next = starts[i + 1] ?? lines.length + 1;
    const end = numbered && isNumber(next - 1) ? next - 1 : next;
    return {
      text: srtWords(lines.slice(at + 1, end)),
      ...{ from: srtSeconds(times.slice(0, 4)), to: srtSeconds(times.slice(4)) },
    };
  });
  return cues.filter((c) => c.text && c.to > c.from).sort((a, b) => a.from - b.from);
}

// These as captions: [{ words, text, from, to }], on whole frames and never two at once.
// The file doesn't say when each word is said, so they share the time.
function captionsOfCues(cues) {
  const shown = [];
  for (const { text, from, to } of cues) {
    const cue = { text, from: snapFrame(from), to: Math.max(snapFrame(to), snapFrame(from + frameDur())) };
    const last = shown.at(-1);
    if (last && cue.from <= last.from) {
      last.text += `\n${text}`; // two people at once
      last.to = Math.max(last.to, cue.to);
    } else {
      if (last) last.to = Math.min(last.to, cue.from);
      shown.push(cue);
    }
  }
  return shown.map((cue) => {
    const words = wordsIn(cue.text);
    const times = spreadTimes(words, [cue.from, cue.to]);
    return { ...cue, words: words.map((text, i) => ({ text, from: times[i] })) };
  });
}
