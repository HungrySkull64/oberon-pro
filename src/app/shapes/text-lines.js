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
