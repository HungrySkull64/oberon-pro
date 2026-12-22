'use strict';
// The ways one song can be mixed into the next, beyond a plain crossfade. A blend
// keeps its way in the arriving clip's `tinMix`; without one it is the plain
// blend of version 0.7. No page elements here (test/mixes.test.js).
//
//   smooth  one fades out as the other fades in
//   bass    both play at full, but only one has its bass: they trade at the cut
//   filter  the first thins out to its highs while the second opens up from its lows
//   echo    the first stops at the cut and echoes away; the second starts there.
//           Nothing is stretched, so it suits songs at very different tempos
//
// `side` below is 'leaving' for the first song and 'arriving' for the second;
// p is how far through the blend it is (0..1).

const BLEND_MIXES = ['smooth', 'bass', 'filter', 'echo'];
const NO_BASS = 220; // Hz: a song without its bass has nothing much under this
const ALL_BASS = 5; // Hz: a filter this low takes nothing away
const MIX_STEP = 64; // samples a moving filter holds still for
const ECHO_FEED = 0.62; // how loud each echo is beside the one before
const MOST_MATCHING = 8; // dB two songs are brought together in loudness by, at most

const blendMixOf = (c) => (c.tinKind === 'beat' && BLEND_MIXES.includes(c.tinMix) ? c.tinMix : null);
const between = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
const easeUp = (x) => Math.sin((x * Math.PI) / 2);

// The blends a clip is in, as { mix, side, holder, other }: other is the song it
// is mixed with.
function blendsOf(c) {
  const out = [];
  const before = c.tin > 0 && blendMixOf(c) && prevAdjacent(c);
  if (before) out.push({ mix: blendMixOf(c), side: 'arriving', holder: { clip: c, side: 'tin' }, other: before });
  const next = nextAdjacent(c);
  if (next && next.tin > 0 && blendMixOf(next))
    out.push({ mix: blendMixOf(next), side: 'leaving', holder: { clip: next, side: 'tin' }, other: next });
  return out;
}

// ---------- How loud ----------

const MIX_LEVELS = {
  smooth: { leaving: (p) => easeUp(1 - p), arriving: (p) => easeUp(p) },
  // Both stay up through the middle; mixLevel keeps the two together from jumping out.
  bass: { leaving: (p) => easeUp(between(p, 1, 0.38)), arriving: (p) => easeUp(between(p, 0, 0.62)) },
  filter: { leaving: (p) => easeUp(between(p, 1, 0.45)), arriving: (p) => easeUp(between(p, 0, 0.4)) },
};

// How loud a clip is at t in one of its blends (0..1).
function mixLevel(blend, t) {
  if (blend.mix !== 'echo') {
    const levels = MIX_LEVELS[blend.mix];
    const p = transitionProgress(blend.holder, t);
    // However much the two overlap, together they are as loud as one song alone.
    return levels[blend.side](p) / Math.hypot(levels.leaving(p), levels.arriving(p));
  }
  const cut = cutTime(blend.holder);
  if (blend.side === 'arriving') return t >= cut ? 1 : 0;
  // The echo itself dies away; this only makes sure it is gone by the end.
  return t < cut ? 1 : 1 - between(t, cut, transitionSpan(blend.holder).to);
}

// How loud a song usually is (0..1): the middle of its louder half.
const usualLoudness = new WeakMap();
function loudnessOf(peaks) {
  if (!usualLoudness.has(peaks)) {
    const sorted = Float32Array.from(peaks).sort();
    usualLoudness.set(peaks, sorted[Math.floor(sorted.length * 0.75)] || 0);
  }
  return usualLoudness.get(peaks);
}

// What brings a clip to the loudness both songs share at t: it moves from the
// first song's to the second's, so neither jumps out. 1 outside the blend.
function matchedLoudness(blend, c, t) {
  if (blend.mix === 'echo' || !c.m.peaks || !blend.other.m.peaks) return 1;
  const cut = cutTime(blend.holder);
  const heard = (x) => Math.max(1e-4, loudnessOf(x.m.peaks) * clipGain(x, mediaTime(x, cut)));
  const apart = 20 * Math.log10(heard(blend.other) / heard(c));
  const p = transitionProgress(blend.holder, t);
  const share = blend.side === 'arriving' ? 1 - p : p;
  return Math.pow(10, (Math.max(-MOST_MATCHING, Math.min(MOST_MATCHING, apart)) * share) / 20);
}

// ---------- What it does to the sound ----------

// The filter on a clip p of the way through: [kind, Hz], or null for none.
function mixFilter({ mix, side }, p, beat) {
  const glide = (a, b, x) => a * Math.pow(b / a, x);
  if (mix === 'bass') {
    // Over about a beat around the cut, `beat` being one as a share of the blend.
    const gone = between(p, 0.5 - beat / 2, 0.5 + beat / 2);
    return ['highpass', glide(ALL_BASS, NO_BASS, side === 'leaving' ? gone : 1 - gone)];
  }
  if (mix !== 'filter') return null;
  if (side === 'leaving') return ['highpass', glide(ALL_BASS, 2400, between(p, 0.1, 1))];
  return ['lowpass', glide(260, 19000, between(p, 0.05, 0.85))];
}

// Runs the filters and echoes of a clip's blends over a block of its sound that
// starts at timeline time t. Volume comes after (transitionMix).
function applyBlendMix(c, s, frames, t, state) {
  for (const blend of blendsOf(c)) {
    const { from, to } = transitionSpan(blend.holder);
    // An echo has to have heard the beat before it.
    const early = blend.mix === 'echo' ? 2 * beatSeconds(c) : 0;
    if (t + frames / AUDIO_RATE <= from - early || t >= to) continue;
    const mem = ((state.blends ||= {})[blend.side] ||= {});
    if (blend.mix === 'echo') {
      if (blend.side === 'leaving') echoOut(blend, c, s, frames, t, mem);
    } else if (blend.mix !== 'smooth') sweepFilter(blend, c, s, frames, t, mem);
  }
}

function sweepFilter(blend, c, s, frames, t, mem) {
  const { from, to } = transitionSpan(blend.holder);
  const beat = Math.min(0.5, beatSeconds(c) / (to - from));
  mem.a ||= new Float64Array(4);
  mem.b ||= new Float64Array(4);
  // Steps are counted along the timeline, so that they fall alike in any block.
  const first = Math.round(t * AUDIO_RATE);
  for (let i = 0, n; i < frames; i += n) {
    const into = (first + i) % MIX_STEP;
    n = Math.min(MIX_STEP - into, frames - i);
    const at = (first + i - into) / AUDIO_RATE;
    if (at < from || at >= to) continue;
    const part = s.subarray(2 * i, 2 * (i + n));
    const dry = part.slice();
    const [kind, hz] = mixFilter(blend, transitionProgress(blend.holder, at), beat);
    const f = biquad(kind, hz, 0.71);
    runBiquad(part, 0, n, f, mem.a);
    runBiquad(part, 0, n, f, mem.b);
    // Eased in and out over a moment, so that nothing clicks where it begins and ends.
    const k = Math.min(1, (at - from) / 0.05, (to - at) / 0.2);
    if (k < 1) for (let j = 0; j < 2 * n; j++) part[j] = dry[j] + (part[j] - dry[j]) * k;
  }
}

const beatSeconds = (c) => (c.m.beat?.bpm > 0 ? 60 / c.m.beat.bpm / speedOf(c) : 0.5);

// Lets the song through until the cut, then only its last beat, over and over,
// quieter and duller each time.
function echoOut(blend, c, s, frames, t, mem) {
  const cut = cutTime(blend.holder);
  const back = Math.round(beatSeconds(c) * AUDIO_RATE);
  mem.line ||= makeLine(back + 2);
  mem.low ||= [0, 0];
  for (let i = 0; i < frames; i++) {
    const at = t + i / AUDIO_RATE;
    const open = between(at, cut + 0.004, cut);
    const out = [0, 1].map((ch) => {
      const x = s[2 * i + ch] * open;
      const echo = readLine(mem.line, ch, back) * (1 - open);
      mem.low[ch] += 0.45 * (echo - mem.low[ch]);
      s[2 * i + ch] = x + mem.low[ch] * ECHO_FEED;
      return s[2 * i + ch];
    });
    writeLine(mem.line, ...out);
    stepLine(mem.line);
  }
}
