'use strict';
// The buttons above the Color Wheels: Balance, and Match to another clip. The
// sums are in match-sums.js; here clips' pictures are fetched and the wheels set.

const MATCH_LOOKS = [0.15, 0.5, 0.85]; // how far into a clip its pictures are taken
const MATCH_CLIPS = 12; // the most clips offered, nearest first
const matching = new Set(); // ids of effects being set right now

// Clip c's picture, small, at timeline time t.
async function smallClipPicture(c, t, size) {
  if (isMade(c)) return madePicture(c, t, size.w, size.h, 'all');
  const p = openClipPicture(c, t, size);
  try {
    return await clipPictureAt(p, t, { stopped: false });
  } finally {
    p.player.stop();
  }
}

// Pixels of clip c as it looks after its effects, or only those before effect `upTo`.
async function clipPixels(c, upTo) {
  const size = { w: 320, h: evenSize((320 * project.h) / project.w) };
  const at = upTo ? c.effects.findIndex((e) => e.id === upTo) : c.effects.length;
  const before = { ...c, effects: c.effects.slice(0, at) };
  const pictures = [];
  for (const part of MATCH_LOOKS) {
    const t = c.start + clipLen(c) * part;
    const picture = await smallClipPicture(c, t, size);
    const out = renderCanvas(size.w, size.h);
    out.ctx.drawImage(withEffects(before, t, picture), 0, 0, size.w, size.h);
    pictures.push(out.ctx.getImageData(0, 0, size.w, size.h).data);
  }
  return pickPixels(pictures);
}

// Sets the wheels of effect `id` on clip c: like clip `other`, or balanced.
async function setWheelsFrom(c, id, other) {
  if (matching.has(id)) return;
  matching.add(id);
  renderEffects();
  const at = stage.now;
  let values = null;
  try {
    const [pixels, like] = await Promise.all([clipPixels(c, id), other && clipPixels(other)]);
    if (pixels.length && (!other || like.length)) values = other ? matchWheels(pixels, like) : balanceWheels(pixels);
  } catch (e) {
    setStatusHint(`Could not read the colors: ${errorText(e)}`);
  }
  matching.delete(id);
  // It takes a moment: the effect or its clip may be gone.
  const now = tl.clips.find((x) => x.id === c.id);
  if (!values || at !== stage.now || !now?.effects.some((e) => e.id === id)) {
    renderEffects();
    return;
  }
  // The sums know nothing of contrast or keyframes, so those start afresh.
  const fresh = (e) => {
    const next = { ...e, params: { ...e.params, contrast: 0, alX: 0, alY: 0, ...values } };
    delete next.keys;
    return next;
  };
  changeEffects(
    now,
    now.effects.map((e) => (e.id === id ? fresh(e) : e)),
  );
  setStatusHint(other ? `Colors matched to ${other.m.name}` : 'Colors balanced');
}

function matchRow(c, e) {
  const row = make('div', 'wh-match');
  const busy = matching.has(e.id);
  const button = (text, title, action) => {
    const b = make('button', 'fx-tune', text);
    b.title = title;
    b.disabled = busy;
    b.addEventListener('click', () => action(b));
    return b;
  };
  row.append(
    button(busy ? 'Looking…' : 'Balance', 'Makes greys grey and spreads the light from dark to bright', () =>
      setWheelsFrom(c, e.id),
    ),
    button('Match to…', 'Gives this clip the light and colors of another one on the timeline', (b) =>
      matchMenu(c, e.id, b),
    ),
    button('Reset', 'Puts these wheels back to the middle, as before balancing', () =>
      swapEffect(c, e.id, startingValues(e)),
    ),
  );
  return row;
}

function matchMenu(c, id, button) {
  const far = (x) => Math.max(x.start - clipEnd(c), c.start - clipEnd(x), 0);
  const others = tl.clips
    .filter((x) => x !== c && trackKind(x.track) === 'video' && !isMade(x))
    .sort((a, b) => far(a) - far(b))
    .slice(0, MATCH_CLIPS)
    .sort((a, b) => a.start - b.start);
  const items = others.map((x) => ({
    label: `${x.m.name} at ${timecode(x.start, project.fps).slice(3, 8)}`,
    picture: matchPicture(x),
    action: () => setWheelsFrom(c, id, x),
  }));
  const r = button.getBoundingClientRect();
  openMenu(r.left, r.bottom + 2, [
    { heading: others.length ? 'Make it look like' : 'No other clip to match yet' },
    ...items,
  ]);
}

function matchPicture(c) {
  const cv = sized(64, 36);
  cv.className = 'match-picture';
  const { thumb } = c.m;
  if (thumb) cv.getContext('2d').drawImage(thumb, 0, 0, 64, 36);
  return cv;
}
