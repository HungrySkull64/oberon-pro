'use strict';
// Captions on the timeline: text clips that know when each of their words was said
// (`clip.caption`: { said, own }, see shapes/word-times.js). All captions look the
// same unless one has a style of its `own`. No page elements here.

const isCaption = (c) => isMade(c) && !!c.caption;
const captionClips = () => tl.clips.filter(isCaption).sort((a, b) => a.start - b.start);
const captionText = (c) => madeEffect(c).params.words;

const withText = (c, change) =>
  c.effects.map((e) => (isLayerKind(e) ? { ...e, params: { ...e.params, ...change } } : e));

// Gives a caption these words, said at these times.
function setCaption(c, words, times) {
  c.effects = withText(c, { words: words.join(' ') });
  c.caption = { ...c.caption, said: words.map((w, i) => [w, times[i]]) };
}

// The words of these captions with their times on the timeline, as { text, from, to }.
function captionWords(clips) {
  return clips.flatMap((c) => {
    const words = wordsIn(captionText(c));
    const times = [...wordTimes(c, words), c.out];
    const at = (t) => c.start + t - c.in;
    return words.map((text, i) => ({ text, from: at(times[i]), to: at(times[i + 1]) }));
  });
}

// ---------- Dividing and joining ----------

// After caption c was cut in two at the start of `right`: each half keeps the words
// said in it. A single word stays in both.
function shareWords(c, right) {
  const words = wordsIn(captionText(c));
  if (words.length < 2) return;
  const times = wordTimes({ ...c, out: right.out }, words);
  const n = Math.max(1, Math.min(words.length - 1, times.filter((t) => t < right.in - 1e-6).length));
  setCaption(c, words.slice(0, n), times.slice(0, n));
  setCaption(right, words.slice(n), times.slice(n));
}

// Divides a caption between two texts, where the second one starts being said.
// Gives the new clip, or null if it is too short to divide.
function divideCaption(c, before, after) {
  const [left, right] = [wordsIn(before), wordsIn(after)];
  if (!left.length || !right.length) return null;
  const times = wordTimes(c, [...left, ...right]);
  const at = snapFrame(c.start + times[left.length] - c.in);
  if (!crosses(c, at)) return null;
  const next = splitClip(c, at);
  setCaption(c, left, times.slice(0, left.length));
  setCaption(next, right, times.slice(left.length));
  return next;
}

// Can b be joined to a: next on the same track, with nothing between them?
const joinable = (a, b) =>
  a.track === b.track && !tl.clips.some((x) => x.track === a.track && x.start > a.start && x.start < b.start);

// Adds caption b's words and time to a, and takes b away.
function joinCaptions(a, b) {
  const later = b.start - b.in - (a.start - a.in);
  const [wordsA, wordsB] = [a, b].map((c) => wordsIn(captionText(c)));
  const times = [...wordTimes(a, wordsA), ...wordTimes(b, wordsB).map((t) => t + later)];
  a.out = a.in + clipEnd(b) - a.start;
  a.tout = b.tout;
  setCaption(a, [...wordsA, ...wordsB], times);
  tl.clips = tl.clips.filter((c) => c !== b);
}

// ---------- One style for all ----------

const sharesStyle = (c) => isCaption(c) && !c.caption.own;
// The one that shows how these captions look.
const styledCaption = (clips) => clips.find(sharesStyle) || clips[0];

// Makes caption c look like `other`, and sit where it does.
function dressLike(c, other) {
  c.effects = withText(c, { ...madeEffect(other).params, words: captionText(c) });
}

// Gives every caption that shares its style the one `c` has now.
function shareCaptionStyle(c) {
  if (!c || !sharesStyle(c)) return;
  for (const x of tl.clips) if (x !== c && sharesStyle(x) && unlocked(x)) dressLike(x, c);
}

// Lets a caption have its own style, or makes it look like the others again.
function setOwnStyle(c, own) {
  c.caption = { ...c.caption, own };
  if (own) return;
  const other = tl.clips.find((x) => x !== c && sharesStyle(x));
  if (other) dressLike(c, other);
}
