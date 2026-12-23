'use strict';
// Edits to a part of one track's sound, from timeline time a to b: taking it
// out, keeping only it, silence, fades and volume. A clip's linked picture is cut
// with it. No page elements here (test/part-edits.test.js); actions.js turns
// these into undo steps.

const partClips = (track, a, b) =>
  tl.clips.filter((c) => c.track === track && c.start < b - 1e-6 && clipEnd(c) > a + 1e-6);

// Takes [a, b) out. With close, what follows moves up. The cut lands on a frame,
// but exactly b - a of the sound goes, so music stays in time across the join.
function takeOutPart(track, a, b, close) {
  const from = snapFrame(a);
  const len = Math.max(frameDur(), snapFrame(b - a));
  const to = from + len;
  const cut = new Set([...partClips(track, from, to), ...partClips(track, from, to).map(linkedClip)].filter(Boolean));
  if ([...cut].some((c) => trackLocked(c.track))) return false;
  for (const t of [from, to]) for (const c of [...cut]) if (crosses(c, t)) cut.add(splitClip(c, t));
  repairLinks();
  const gone = [...cut].filter((c) => c.start >= from - 1e-6 && clipEnd(c) <= to + 1e-6);
  const partners = new Map(gone.map((g) => [g.id, linkedClip(g)]));
  for (const c of cut) if (Math.abs(c.start - to) < 1e-6 && !c.link) slipClip(c, b - a - len);
  tl.clips = tl.clips.filter((c) => !gone.includes(c));
  if (close) closeGaps(gone, partners);
  return gone.length > 0;
}

// Moves what a clip plays, without moving the clip. Where the media runs out, the
// clip ends a frame sooner.
function slipClip(c, by) {
  by *= wayOf(c) * speedOf(c);
  // With a ramp it would no longer last as long.
  if (c.ramp || c.in + by < 0) return;
  c.in += by;
  c.out += by;
  const frame = frameDur() * speedOf(c);
  if (c.out > mediaLength(c.m)) c.out -= Math.ceil((c.out - mediaLength(c.m)) / frame) * frame;
}

// Trims the clips there to [a, b), leaving everything where it is.
function keepOnlyPart(track, a, b) {
  const [from, to] = [snapFrame(a), Math.max(snapFrame(a) + frameDur(), snapFrame(b))];
  const kept = partClips(track, from, to);
  for (const c of new Set([...kept, ...kept.map(linkedClip)].filter(Boolean))) {
    const [start, end] = [Math.max(c.start, from), Math.min(clipEnd(c), to)];
    if (end <= start || trackLocked(c.track)) continue;
    if (start > c.start) c.tin = 0;
    if (end < clipEnd(c)) c.tout = 0;
    Object.assign(c, trimmedTo(c, start, end));
  }
}

// Changes the volume line of every clip in [a, b): change(effects, from, to)
// gets the part of the clip's media that is inside, and gives new effects.
function changePartVolume(track, a, b, change) {
  for (const c of partClips(track, a, b)) {
    if (!takesEffects(c, 'audio')) continue;
    c.effects = change(c.effects, ...mediaSpan(c, Math.max(a, c.start), Math.min(b, clipEnd(c))));
  }
}

// Fades [a, b). Right at the clip's own start or end it is the clip's fade, which
// can be dragged on the timeline; anywhere else it goes on the volume line.
const OTHER_WAY = { in: 'out', out: 'in' };
function fadePart(track, a, b, way) {
  for (const c of partClips(track, a, b)) {
    const [x, y] = [Math.max(a, c.start), Math.min(b, clipEnd(c))];
    if (way === 'in' && x - c.start < frameDur() && !prevAdjacent(c))
      Object.assign(c, { tin: y - x, tinKind: 'dissolve' });
    else if (way === 'out' && clipEnd(c) - y < frameDur() && !nextAdjacent(c))
      Object.assign(c, { tout: y - x, toutKind: 'dissolve' });
    else c.effects = fadedPart(c.effects, ...mediaSpan(c, x, y), c.back ? OTHER_WAY[way] : way);
  }
}

// How many dB would bring the loudest point of [a, b) to `peak` dB, or null if
// there is nothing to hear.
function dbToFull(track, a, b, peak = -1) {
  const loudest = partClips(track, a, b).map((c) => {
    if (!c.m.peaks || !takesEffects(c, 'audio')) return 0;
    const [x, y] = mediaSpan(c, Math.max(a, c.start), Math.min(b, clipEnd(c)));
    return loudestIn(c.m.peaks, WAVE_PER_SECOND, x, y, c.effects);
  });
  const most = Math.max(0, ...loudest);
  return most > 0.0005 ? peak - 20 * Math.log10(most) : null;
}

// Takes the pauses out of [a, b) and closes them up. Returns how many there
// were and how many seconds went.
function takeOutPauses(track, a, b) {
  const pauses = partClips(track, a, b).flatMap((c) => {
    if (!c.m.peaks) return [];
    const [x, y] = mediaSpan(c, Math.max(a, c.start), Math.min(b, clipEnd(c)));
    return findPauses(c.m.peaks, WAVE_PER_SECOND, x, y).map((p) => timeSpan(c, ...p));
  });
  // Last first, so the earlier ones stay where they were found.
  pauses.sort((p, q) => q[0] - p[0]);
  const before = tlDurationOf(track);
  const done = pauses.filter(([x, y]) => takeOutPart(track, x, y, true)).length;
  return { count: done, seconds: before - tlDurationOf(track) };
}

const tlDurationOf = (track) => partClips(track, 0, Infinity).reduce((sum, c) => sum + clipLen(c), 0);
