'use strict';
// Linked clips: a video with sound goes on the timeline as two clips, its
// picture on a video track and its sound on the audio track below, joined by a
// shared `link` number. Picking, moving, trimming, cutting and deleting one does
// the same to the other while Linked Selection is on (Alt+click takes just one).
// Ctrl+L unlinks or links them. No page elements here.
//
// The sound goes on the audio track with the same number (soundTrackFor).
//
// Each clip also says which part of its media it uses: `use` is 'video' (the
// picture only), 'audio' (the sound only) or undefined (all of it).

// Does this media have both a picture and sound, so it goes on as a pair?
const hasPictureAndSound = (m) => m.kind === 'video' && !!(m.info && m.info.video && m.info.audio);

// The other half of a linked pair, or undefined.
function linkedClip(c) {
  return c.link ? tl.clips.find((x) => x !== c && x.link === c.link) : undefined;
}

// The clips plus their other halves, if Linked Selection is on.
function withLinked(clips) {
  if (!tl.linked) return clips;
  const out = new Set(clips);
  for (const c of clips) {
    const p = linkedClip(c);
    if (p) out.add(p);
  }
  return [...out];
}

// The picture and sound halves of new media, linked, with no effects yet.
function linkedPair(base, soundTrack) {
  const link = tl.nextLink++;
  const picture = { ...base, use: 'video', link };
  const sound = { ...base, id: tl.nextId++, track: soundTrack, use: 'audio', link, effects: [] };
  return [picture, sound];
}

// Cuts, copies and overwrites can leave more than two clips sharing a link, or a
// half on its own. Pairs them up again by where they start (each picture with
// the sound that starts nearest it) and drops links that have no partner.
function repairLinks() {
  const groups = new Map();
  for (const c of tl.clips) if (c.link) groups.set(c.link, [...(groups.get(c.link) || []), c]);
  for (const group of groups.values()) {
    const pictures = group.filter((c) => trackKind(c.track) === 'video');
    const sounds = group.filter((c) => trackKind(c.track) === 'audio');
    if (group.length === 2 && pictures.length === 1) continue;
    let first = true;
    for (const p of pictures.sort((a, b) => a.start - b.start)) {
      const s = nearestByStart(sounds, p);
      if (!s) break;
      sounds.splice(sounds.indexOf(s), 1);
      const link = first ? p.link : tl.nextLink++;
      first = false;
      p.link = link;
      s.link = link;
      p.paired = true;
      s.paired = true;
    }
    for (const c of group) {
      if (!c.paired) c.link = null;
      delete c.paired;
    }
  }
}

// The clip that starts nearest c, if it overlaps c in time at all.
function nearestByStart(clips, c) {
  let best = null;
  for (const x of clips) if (!best || Math.abs(x.start - c.start) < Math.abs(best.start - c.start)) best = x;
  return best && best.start < clipEnd(c) - 1e-9 && clipEnd(best) > c.start + 1e-9 ? best : null;
}

// Closes the gaps left by deleted clips (last first, so earlier shifts stay
// right). What follows on the gap's track slides left, and so do the linked
// halves of what slides, where they have room, so picture and sound stay
// together. A deleted pair leaves one gap across both its tracks.
// `partners` maps each deleted clip's id to its linked half as it was.
function closeGaps(gone, partners) {
  const done = new Set();
  for (const g of gone.sort((a, b) => b.start - a.start)) {
    if (done.has(g.id)) continue;
    const p = partners.get(g.id);
    const pair = p && gone.includes(p) && Math.abs(p.start - g.start) < 1e-6 && clipLen(p) === clipLen(g);
    if (pair) done.add(p.id);
    const tracks = pair ? [g.track, p.track] : [g.track];
    const len = clipLen(g);
    const moving = new Set(
      tl.clips.filter((c) => unlocked(c) && tracks.includes(c.track) && c.start >= clipEnd(g) - 1e-9),
    );
    for (const c of [...moving]) {
      const half = linkedClip(c);
      if (half && unlocked(half) && !moving.has(half) && roomBefore(half, len, moving)) moving.add(half);
    }
    for (const c of moving) c.start = snapFrame(c.start - len);
  }
}

// Is the stretch just before c, `len` long, free on its track (apart from
// clips that are moving too)?
function roomBefore(c, len, moving) {
  if (c.start - len < -1e-9) return false;
  return !tl.clips.some(
    (x) =>
      x.track === c.track && !moving.has(x) && x !== c && x.start < c.start - 1e-9 && clipEnd(x) > c.start - len + 1e-9,
  );
}

// Ctrl+L: unlinks the selected clips if any are linked; otherwise links one
// selected picture with one selected sound from the same media.
function toggleLink() {
  const sel = selectedClips();
  if (!sel.length) return;
  commit();
  if (sel.some((c) => c.link)) {
    for (const c of sel) c.link = null;
    setStatusHint('Unlinked: picture and sound now move on their own');
  } else {
    const pictures = sel.filter((c) => trackKind(c.track) === 'video');
    const sounds = sel.filter((c) => trackKind(c.track) === 'audio');
    if (pictures.length !== 1 || sounds.length !== 1 || pictures[0].m !== sounds[0].m) {
      tl.undo.pop();
      setStatusHint('To link, select one picture clip and one sound clip from the same file');
      return;
    }
    const link = tl.nextLink++;
    pictures[0].link = link;
    sounds[0].link = link;
    setStatusHint('Linked: picture and sound move together');
  }
  timelineChanged();
}

// Linked Selection on or off (the chain button above the timeline).
function toggleLinkedSelection() {
  tl.linked = !tl.linked;
  setStatusHint(
    tl.linked
      ? 'Linked Selection on: picture and sound are picked together'
      : 'Linked Selection off: pick picture and sound one at a time',
  );
  renderTimeline();
}
