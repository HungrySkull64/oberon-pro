'use strict';
// Text as lines: where it wraps and how much room it takes (test/shapes.test.js).
// No page elements here; paint.js measures and draws the letters.

// The words as they are shown.
const shownWords = (p) => (p.caps === 'upper' ? p.words.toUpperCase() : p.words);

// Breaks text into lines no wider than `wide`, at spaces and where Enter was
// pressed. A single word that is wider keeps a line to itself. measure(text) gives a width.
function wrapText(text, wide, measure) {
  return text.split('\n').flatMap((typed) => {
    const lines = [];
    let line = null;
    for (const word of typed.split(' ')) {
      const longer = line === null ? word : `${line} ${word}`;
      if (line === null || measure(longer) <= wide) line = longer;
      else {
        lines.push(line);
        line = word;
      }
    }
    return [...lines, line];
  });
}

// Do the words show one after another?
const byWord = (p) => !!p.say && p.say !== 'all';

// The single words of lines laid out by layOutText: [{ text, x, y, w }], x their left side.
function placeWords(lines, align, measure) {
  const share = { left: 0, center: 0.5, right: 1 }[align];
  return lines.flatMap((l) => {
    const left = l.x - measure(l.text) * share;
    return [...l.text.matchAll(/\S+/g)].map((m) => ({
      text: m[0],
      x: left + measure(l.text.slice(0, m.index)),
      y: l.y,
      w: measure(m[0]),
    }));
  });
}

// The lines with their places around the middle: { lines: [{ text, x, y }], w, h }.
// x is where the line is held (its left, middle or right, as aligned), y its middle.
function layOutText(p, measure) {
  const texts = wrapText(shownWords(p), p.wide, measure);
  const step = (p.size * p.leading) / 100;
  const x = { left: -p.wide / 2, center: 0, right: p.wide / 2 }[p.align];
  return {
    lines: texts.map((text, i) => ({ text, x, y: (i - (texts.length - 1) / 2) * step })),
    w: Math.max(0, ...texts.map(measure)),
    h: texts.length * step,
  };
}
