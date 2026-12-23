'use strict';
// Making captions out of words: which words are heard where on the timeline, which
// go together, and how long each caption shows (test/captions.test.js). No page
// elements here. A word is { text, from, to }, in seconds on the timeline.

const PAUSE = 0.7; // seconds of quiet that always start a new caption
const HOLD = 1; // a caption stays up until the next one, if that comes this soon
const LINGER = 0.4; // seconds a caption stays after its last word otherwise

// The words heard in these clips, in order. `heard` maps media to its words. The
// same recording laid over itself, as people do to make it louder, counts once.
// Backwards, there are no words to read.
function wordsOnTimeline(clips, heard) {
  const forwards = clips.filter((c) => !c.back);
  const all = forwards.flatMap((c) =>
    (heard.get(c.m) || [])
      .filter((w) => w.from >= c.in - 1e-6 && w.from < c.out - 1e-6)
      .map((w) => ({
        text: w.text,
        from: timeOfMedia(c, w.from),
        to: Math.min(clipEnd(c), timeOfMedia(c, w.to)),
      })),
  );
  all.sort((a, b) => a.from - b.from);
  return all.filter(
    (w, i) => !all.slice(Math.max(0, i - 4), i).some((x) => x.text === w.text && w.from - x.from < 0.05),
  );
}

// Stretches of speech without a pause or the end of a sentence inside.
function phrasesOf(words) {
  const phrases = [];
  words.forEach((w, i) => {
    const last = words[i - 1];
    if (!last || endsSentence(last) || w.from - last.to > PAUSE) phrases.push([]);
    phrases[phrases.length - 1].push(w);
  });
  return phrases;
}

// Divides one phrase into captions of about the same length, so no word is left
// alone at the end, and rather after a comma. `room`: see groupWords.
function dividePhrase(words, { widthOf, wide, most }) {
  const best = [{ cost: 0, first: 0 }]; // best[n]: the best way to divide the first n words
  for (let end = 1; end <= words.length; end++) {
    best[end] = { cost: Infinity, first: end - 1 };
    for (let first = end - 1; first >= 0 && end - first <= most; first--) {
      const full = widthOf(words.slice(first, end).map((w) => w.text)) / wide;
      if (full > 1 && first < end - 1) break;
      const left = Math.max(0, 1 - Math.max(full, (end - first) / most));
      const comma = end === words.length || /[,;:]$/.test(words[end - 1].text) ? 0 : 0.1;
      const cost = best[first].cost + left * left + comma;
      if (cost < best[end].cost) best[end] = { cost, first };
    }
  }
  const groups = [];
  for (let end = words.length; end > 0; end = best[end].first) groups.unshift(words.slice(best[end].first, end));
  return groups;
}

// The words divided into captions. room: { widthOf(texts), wide, most }: how wide
// words are together, how wide a caption may get, and how many words it may have.
const groupWords = (words, room) => phrasesOf(words).flatMap((p) => dividePhrase(p, room));

// When each caption shows: [{ words, from, to }], on whole frames and never two at once.
function timeCaptions(groups) {
  const spans = [];
  groups.forEach((words, i) => {
    const said = words[words.length - 1].to;
    const next = groups[i + 1]?.[0].from ?? Infinity;
    const from = Math.max(snapFrame(words[0].from), spans[i - 1]?.to ?? 0);
    const to = next - said < HOLD ? next : said + LINGER;
    spans.push({ words, from, to: Math.max(snapFrame(to), snapFrame(from + frameDur())) });
  });
  return spans;
}
