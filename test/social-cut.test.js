'use strict';
// How a social clip is cut (src/app/social/): the best parts of clips, on the beat of a
// song, or what someone says.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const t = load(
  [
    ...['timeline/tracks.js', 'timeline/timeline.js', 'sound/song-shape.js', 'touchup/slips.js', 'touchup/plan.js'],
    ...['social/styles.js', 'social/moments.js', 'social/cut.js'],
  ],
  [
    ...['SOCIAL_STYLES', 'pictureFacts', 'scorePictures', 'bestPart', 'bestOfSong', 'barLevels'],
    ...['cutMoments', 'cutTalk', 'halfShot', 'lineTimes'],
  ],
  { project: { fps: 30 } },
);
const styles = Object.entries(t.SOCIAL_STYLES);
const { punch } = t.SOCIAL_STYLES;
const video = (length, more) => ({ length, still: false, seen: null, ...more });

// Every shot follows the last, and lies within its source.
function checkShots(shots, sources) {
  assert.strictEqual(shots[0].start, 0);
  shots.forEach((s, i) => {
    if (i) assert.strictEqual(s.start, shots[i - 1].end);
    assert.ok(s.end > s.start);
    const { length, still } = sources[s.source];
    assert.ok(s.in >= 0 && (still || s.in + s.end - s.start <= length + 1 / 30), `shot ${i} goes past its clip`);
  });
}

test('every style fills the time, whatever the clips and the song', () => {
  const sets = [
    [video(60)],
    [video(8), video(6), video(3), video(20)],
    [video(0.9), video(30)],
    [video(0, { still: true }), video(12), video(0, { still: true })],
  ];
  for (const [name, style] of styles)
    for (const sources of sets)
      for (const bpm of [0, 70, 124, 178]) {
        const { shots, left } = plain(t.cutMoments(sources, style, { length: 15, bpm }));
        checkShots(shots, sources);
        const end = shots.at(-1).end;
        assert.ok(end <= 15.02 && end > 12, `${name} at ${bpm} lasts ${end}`);
        assert.strictEqual(left, 0, `${name} at ${bpm} left one out`);
      }
});

test('with a song, every cut is on a beat or halfway to one', () => {
  const { shots } = t.cutMoments([video(60), video(60)], punch, { length: 30, bpm: 124 });
  for (const s of shots) {
    const beats = (s.start * 124) / 60;
    assert.ok(Math.abs(beats * 2 - Math.round(beats * 2)) < 0.08, `a cut at beat ${beats}`);
  }
});

test('many clips get quick shots, so that all are in it; too many are left out', () => {
  const many = (n) => Array.from({ length: n }, () => video(5));
  const twenty = t.cutMoments(many(20), punch, { length: 15, bpm: 0 });
  assert.strictEqual(twenty.left, 0);
  const forty = t.cutMoments(many(40), punch, { length: 15, bpm: 0 });
  assert.strictEqual(forty.left, 15);
});

test('little material makes a shorter clip, and none makes no shots', () => {
  const { shots } = t.cutMoments([video(2), video(3)], punch, { length: 30, bpm: 0 });
  assert.ok(shots.at(-1).end > 4 && shots.at(-1).end <= 5);
  assert.strictEqual(t.cutMoments([video(0.1)], punch, { length: 15, bpm: 0 }).shots.length, 0);
});

test('shots of one clip never show the same twice, and go forward', () => {
  const { shots } = t.cutMoments([video(16), video(20)], punch, { length: 30, bpm: 0 });
  for (const source of [0, 1]) {
    const own = shots.filter((s) => s.source === source);
    own.forEach((s, i) => i && assert.ok(s.in >= own[i - 1].in + own[i - 1].end - own[i - 1].start - 1 / 30));
  }
});

// Pictures of 4 by 1 pixels of these greys.
const grey = (...v) => Uint8Array.from(v.flatMap((x) => [x, x, x, 255]));

test('dark pictures score nothing, moving ones most, and a jump is noticed', () => {
  const pictures = [grey(0, 0, 0, 0), grey(90, 120, 90, 120), grey(100, 130, 100, 130), grey(120, 150, 120, 150)];
  pictures.push(grey(120, 150, 120, 150), grey(255, 20, 255, 230));
  const facts = [];
  for (const p of pictures) facts.push(t.pictureFacts(p, 4, facts.at(-1)?.grey));
  const { scores, jumps } = plain(t.scorePictures(facts, [0, 0, 0, 0, 0, 0]));
  assert.strictEqual(scores[0], 0);
  assert.ok(scores[3] > scores[2] && scores[2] > scores[4]);
  assert.deepStrictEqual(jumps, [false, true, false, false, false, true]);
});

test('the best part is where it scores best, with no jump inside', () => {
  const scores = Array.from({ length: 40 }, (_, i) => (i >= 20 && i < 28 ? 1 : 0.2));
  const jumps = scores.map(() => false);
  assert.strictEqual(t.bestPart({ rate: 4, scores, jumps }, [0, 10], 2), 5);
  jumps[24] = true;
  const at = t.bestPart({ rate: 4, scores, jumps }, [0, 10], 1);
  assert.ok(at === 5 || at === 6);
  assert.strictEqual(t.bestPart(null, [0, 10], 2), 4);
});

test('a song is used from a bar where it gets going, and long enough', () => {
  const peaks = Float32Array.from({ length: 6000 }, (_, i) => (i < 1600 ? 0.1 : 0.8));
  const bars = t.barLevels(peaks, 100, { bpm: 120, first: 0 }, [0, 60]);
  assert.strictEqual(t.bestOfSong(bars, 15, 60), 16);
  assert.ok(t.bestOfSong(bars, 50, 60) <= 10);
  assert.strictEqual(t.bestOfSong([], 15, 60), 0);
});

// Talking: words of 0.3 s, `every` seconds apart, a sentence every five.
function talk(from, count, every = 0.4) {
  return Array.from({ length: count }, (_, i) => ({
    text: `w${i}${i % 5 === 4 ? '.' : ''}`,
    from: from + i * every,
    to: from + i * every + 0.3,
  }));
}
function talking(length, words) {
  const peaks = new Float32Array(length * 100).fill(0.002);
  for (const w of words) peaks.fill(0.5, Math.round(w.from * 100), Math.round(w.to * 100));
  return { ...video(length), words, peaks, perSecond: 100 };
}

test('talking loses its loose ends and pauses, and keeps every word', () => {
  const words = [...talk(3, 10), ...talk(12, 10)];
  const { shots, left } = plain(t.cutTalk([talking(20, words)], { length: Infinity }));
  assert.strictEqual(left, 0);
  assert.ok(shots.at(-1).end < 9.5, `${shots.at(-1).end}`);
  for (const w of words)
    assert.ok(
      shots.some((s) => w.from >= s.in - 1 / 30 && w.to <= s.in + s.end - s.start + 1 / 30),
      `${w.text} at ${w.from}`,
    );
});

test('talking that is too long ends with a sentence near the length', () => {
  const words = talk(1, 100);
  const { shots } = t.cutTalk([talking(45, words), video(5)], { length: 15 });
  const { end } = shots.at(-1);
  assert.ok(end > 11 && end < 17, `${end}`);
  assert.ok(shots.length > 2);
  shots.forEach(
    (s, i) => i && assert.ok(Math.abs(shots[i - 1].in + shots[i - 1].end - shots[i - 1].start - s.in) < 1e-9),
  );
  const last = shots.at(-1).in + end - shots.at(-1).start;
  assert.ok(words.some((w) => w.text.endsWith('.') && Math.abs(w.to + 0.1 - last) < 0.05));
});

test('a clip nobody talks in is a short look between', () => {
  const { shots } = plain(t.cutTalk([talking(8, talk(1, 10)), video(20)], { length: 30 }));
  const look = shots.find((s) => s.source === 1);
  assert.ok(Math.abs(look.end - look.start - 1.8) < 0.05);
});

test('lines of words share the time and change on a cut', () => {
  const { shots } = t.cutMoments([video(60)], punch, { length: 15, bpm: 0 });
  const times = plain(t.lineTimes(3, shots));
  assert.strictEqual(times.length, 3);
  assert.strictEqual(times[0][0], 0);
  assert.strictEqual(times[2][1], shots.at(-1).end);
  for (const [from] of times) assert.ok(shots.some((s) => s.start === from));
  assert.ok(t.lineTimes(50, shots).length <= shots.length);
  assert.ok(t.lineTimes(1, shots)[0][1] < 6);
});
