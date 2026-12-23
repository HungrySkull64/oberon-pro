'use strict';
// Puts a social clip together as a sequence of its own: shots, their colors and moves,
// words, captions, a filling line and a song, all ordinary clips and effects on tracks
// with names. No page elements here (test/social-lay-out.test.js), apart from measuring
// letters. The plan comes from cut.js.

const SOCIAL_SHAPES = {
  '9:16': { label: 'Vertical 9:16', title: 'TikTok, Reels and Shorts' },
  '4:5': { label: 'Portrait 4:5', title: 'Instagram posts' },
  '1:1': { label: 'Square 1:1', title: 'Feeds' },
};
const WORDS_WIDE = 0.76; // of the picture: clear of the buttons phone apps lay over it
const WORDS_HIGH = 0.24;
const WORDS_MOST = 0.17; // the largest letters, as a share of the picture's shorter side
const CLIPS_UNDER_SONG = -16; // dB
const SONG_UNDER_TALK = -14;
const SONG_DUCK = { by: 8, back: 500 };
const SONG_FADE = 0.8; // seconds
const BAR_HIGH = 14; // px

// An empty sequence for one. Its tracks come as they are needed.
function emptySocialClip(shape) {
  const settings = { ...readSettings({ ...shapeSize(shape, 1080), rate: '30/1' }), unknownEffects: [] };
  return makeSequence(0, 'Social media clip', { settings, tracks: [] });
}

// The next free track of a kind, with a name: its id.
function namedTrack(kind, name, more = {}) {
  const track = { ...newTrack(kind, tracksOf(kind).length + 1), name, ...more };
  setTracks([...TRACKS, track]);
  return track.id;
}

// plan: { shots, media (by source), style, lines, captions ([{ words, from, to }]),
//         song: { m, from } or null, talk }
// Call it inside inSequence, on an empty one.
function layOutSocial(plan) {
  const { shots, style, song, talk } = plan;
  const end = shots[shots.length - 1].end;
  if (style.backdrop) putBackdrop(style.backdrop, end);
  const sounds = namedTrack('audio', 'Clips', song && !talk ? { level: CLIPS_UNDER_SONG } : {});
  const pictures = namedTrack('video', 'Clips');
  const reframes = sharedReframes(shots);
  shots.forEach((shot, i) => putShot(plan, shot, i, { pictures, sounds, reframe: reframes[i] }));
  putLines(plan);
  if (plan.captions?.length) putSocialCaptions(plan);
  if (style.bar) putBar(style.bar, end);
  if (song) putSong(song, end, talk ? { level: SONG_UNDER_TALK, duck: { under: sounds, ...SONG_DUCK } } : {});
  fitTransitions();
}

function putMade(track, [from, to], effects) {
  tl.clips.push({ ...newClip(MADE_MEDIA, track, from, 0, to - from), effects });
}

function putBackdrop(values, end) {
  const { w, h } = unitFrame(project);
  putMade(namedTrack('video', 'Color'), [0, end], [makeEffect('shape', { shape: 'box', w, h, ...values })]);
}

// ---------- The shots ----------

// The Reframe effect of every shot. Shots from about the same part of a clip share one, like
// the parts of a clip cut in two: its subject is looked for once, with more to go by, and
// picking another one puts all of them right.
const SAME_PART = 3; // seconds
function sharedReframes(shots) {
  const inOrder = shots.map((shot, i) => ({ ...shot, i })).sort((a, b) => a.source - b.source || a.in - b.in);
  const found = [];
  let [last, till, effect] = [null, 0, null];
  for (const shot of inOrder) {
    if (last?.source !== shot.source || shot.in > till + SAME_PART) [till, effect] = [0, makeEffect('reframe')];
    found[shot.i] = effect;
    till = Math.max(till, shot.in + shot.end - shot.start);
    last = shot;
  }
  return found;
}

function putShot({ media: from, style, shots, talk }, shot, i, tracks) {
  const m = from[shot.source];
  const len = shot.end - shot.start;
  const base = newClip(m, tracks.pictures, shot.start, shot.in, shot.in + len);
  const both = hasPictureAndSound(m) ? linkedPair(base, tracks.sounds) : [base];
  const [picture] = both;
  const move = talk ? talkMove(len, i, style) : SHOT_MOVES[style.move](len, i);
  picture.effects = [
    ...(needsReframe(picture, project) ? [{ ...tracks.reframe }] : []),
    ...style.grade.map(([type, values]) => makeEffect(type, values)),
    ...moveEffects(move, shot.in),
  ];
  const change = i && !talk && style.changes[(i - 1) % style.changes.length];
  if (change) {
    const before = shots[i - 1].end - shots[i - 1].start;
    picture.tin = Math.min(change.len, 0.6 * Math.min(len, before));
    Object.assign(picture, {
      ...{ tinKind: change.type, tinPace: 'soft' },
      ...(change.dir && { tinDir: change.dir }),
      ...(change.set && { tinSet: { ...change.set } }),
    });
  }
  tl.clips.push(...both);
}

// Someone talking is not shaken about: the picture only changes size from part to part.
function talkMove(len, turn, style) {
  const [a, b] = turn % 2 ? [116, 119] : [100, 103];
  const small = style.move === 'bounce' ? 4 : 0; // cards stay inside the picture
  return { transform: { scale: steadily(a - small, b - small, len) } };
}

// ---------- The words ----------

// The words in lines, and the size at which they fill their room: { words, size }. The
// lines are fixed, so that they don't break anew when the user changes the size a little.
function fittedWords(words, look, { wide, high, most }) {
  const plain = { ...madeValues(look), words, size: 100 };
  const measure = letterRuler(plain);
  for (let size = most; ; size -= 4) {
    const lines = wrapText(words, (wide * 100) / size, (text) => measure(shownWords({ ...plain, words: text })));
    const widest = Math.max(...lines.map((l) => measure(shownWords({ ...plain, words: l }))));
    const fits = (widest * size) / 100 <= wide && (lines.length * size * plain.leading) / 100 <= high;
    if (fits || size <= 40) return { words: lines.join('\n'), size };
  }
}

// `glow` in a style's words is a shadow around them, not a value of the text.
function madeValues({ glow, ...look }) {
  return makeEffect('text', look).params;
}

function putLines({ lines, style, shots }) {
  if (!lines.length) return;
  const track = namedTrack('video', 'Words');
  const { w, h } = unitFrame(project);
  const room = { wide: w * WORDS_WIDE, high: h * WORDS_HIGH, most: Math.round(Math.min(w, h) * WORDS_MOST) };
  const y = Math.round(-h * (h > w ? 0.25 : 0.27));
  const end = shots[shots.length - 1].end;
  lineTimes(lines.length, shots).forEach(([from, to], i) => {
    const fitted = fittedWords(lines[i], style.words, room);
    const values = {
      ...sizedWith(style.words, fitted.size / room.most),
      ...fitted,
      y,
      wide: Math.round(room.wide * 1.25),
    };
    const move = WORD_MOVES[style.wordsMove](to - from, y, { first: !i, last: to >= end - 1e-6 });
    const effects = [makeEffect('text', values), ...glowOf(style.words), ...moveEffects(move, 0)];
    putMade(track, [from, to], effects);
  });
}

// A look for smaller letters: what is around them gets thinner too, but not as much.
function sizedWith(look, share) {
  const values = madeValues(look);
  const k = (1 + share) / 2;
  return { ...values, line: Math.round(values.line * k), backRoom: Math.round(values.backRoom * k) };
}

const glowOf = ({ glow }) => (glow ? [makeEffect('shadow', { distance: 0, soft: 36, dark: 100, tone: glow })] : []);

// ---------- Captions ----------

function putSocialCaptions({ captions, style }) {
  const track = namedTrack('video', 'Captions');
  const look = socialCaptionLook(style);
  const clips = captions.map((c) => captionClip(c, track, look));
  for (const c of clips) c.effects = [...c.effects, ...glowOf(style.words)];
  tl.clips.push(...clips);
}

// Captions look like the style's words, but smaller, and low in the picture.
function socialCaptionLook({ words, captions }) {
  const { w, h } = unitFrame(project);
  const { y } = newCaptionStyle();
  const lit = words.back ? {} : { say: 'light', sayTone: '#ffe14d' };
  return {
    ...sizedWith({ ...words, turn: 0, ...lit, ...captions }, 0.5),
    ...{ size: Math.round(Math.min(w, h) * CAPTION_LENGTHS.short.size * 0.85), wide: Math.round(w * WORDS_WIDE), y },
  };
}

// The words said in these shots, in captions of a few words.
function socialCaptions(shots, sources, style) {
  const look = socialCaptionLook(style);
  const words = shots.flatMap(({ source, start, end, in: from }) =>
    (sources[source].words || [])
      .filter((w) => w.from >= from - 1e-6 && w.from < from + end - start - 1e-6 && !FILLERS.has(plainWord(w)))
      .map((w) => ({ text: w.text, from: start + w.from - from, to: Math.min(end, start + w.to - from) })),
  );
  const { most } = CAPTION_LENGTHS.short;
  const captions = timeCaptions(
    groupWords(words, { most, wide: look.wide, widthOf: (t) => textWidth(look, t.join(' ')) }),
  );
  const last = shots[shots.length - 1].end;
  return captions.map((c) => ({ ...c, to: Math.min(c.to, last) })).filter((c) => c.to > c.from);
}

// ---------- The line that fills, and the song ----------

function putBar([tone, tone2], end) {
  const { w, h } = unitFrame(project);
  const bar = makeEffect('shape', {
    ...{ shape: 'box', x: 0, y: (BAR_HIGH - h) / 2, w, h: BAR_HIGH },
    ...{ fill: 'gradient', tone, tone2, slant: 0 },
  });
  const keys = (a, b) => [
    { t: 0, v: a, ease: 'linear' },
    { t: end, v: b, ease: 'linear' },
  ];
  putMade(namedTrack('video', 'Progress'), [0, end], [{ ...bar, keys: { x: keys(-w / 2, 0), w: keys(1, w) } }]);
}

function putSong({ m, from }, end, strip) {
  const to = Math.min(from + end, mediaLength(m));
  const c = newClip(m, namedTrack('audio', 'Music', strip), 0, from, to);
  if (m.kind !== 'audio') c.use = 'audio';
  c.tout = Math.min(SONG_FADE, clipLen(c) / 2);
  tl.clips.push(c);
}
