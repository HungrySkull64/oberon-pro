'use strict';
// Setting a sound effect up for a clip by listening to it: when it is added, and
// from the button on its card. The engine works out what is heard
// (engine/core/src/sound/check.rs).

const CHECK_SECONDS = 40; // of a longer clip, this much in all is listened to
const CHECK_PIECE = 4;

// Listens to clip c (or timeline seconds a to b of it) as effects before `upTo` leave
// it. See check.rs for the answer; null if there is nothing to hear.
async function checkClipSound(c, { a = c.start, b = clipEnd(c), upTo } = {}) {
  const from = Math.max(a, c.start);
  const len = Math.min(b, clipEnd(c)) - from;
  const count = len <= CHECK_SECONDS ? Math.ceil(len / CHECK_PIECE) : CHECK_SECONDS / CHECK_PIECE;
  const all = clipEffects(c, 'audio');
  const at = all.findIndex((e) => e.id === upTo);
  const before = at < 0 ? [] : all.slice(0, at);
  const pieces = [];
  for (let i = 0; i < count; i++) {
    const t = from + (i * len) / count;
    const s = await readClipSound(c, t, Math.min(CHECK_PIECE, from + len - t));
    if (s) pieces.push(withSoundEffects(before, s, mediaTime(c, t)));
  }
  return ob.checkSound(pieces);
}

// A new effect of this type, set up for clip c.
async function tunedEffect(type, c) {
  const heard = await checkClipSound(c);
  return makeEffect(type, heard ? EFFECT_BY_TYPE.get(type).tune(heard) : {});
}

const tuning = new Set(); // ids of effects being set up right now

// Sets up effect `id` on clip c. It is part of adding the effect, or (`ownStep`) an
// undo step of its own.
async function tuneEffect(c, id, ownStep) {
  if (tuning.has(id)) return;
  const def = EFFECT_BY_TYPE.get(effectOf(c, id).type);
  tuning.add(id);
  renderEffects();
  const part = pickedPart(c);
  const heard = await checkClipSound(c, { ...part, upTo: id }).catch(() => null);
  tuning.delete(id);
  // Listening takes a moment: the effect or its clip may be gone.
  const now = tl.clips.find((x) => x.id === c.id);
  if (!now?.effects.some((e) => e.id === id) || !heard) {
    renderEffects();
    if (!heard) setStatusHint(`${def.name}: too short or too quiet to go by, so its settings stay as they are`);
    return;
  }
  if (ownStep) commit();
  const values = def.tune(heard);
  now.effects = now.effects.map((e) => (e.id === id ? { ...e, params: { ...e.params, ...values } } : e));
  lookChanged();
  setStatusHint(tuneMessage(def, heard));
}

// The part of clip c picked out in the Sound panel, if any.
function pickedPart(c) {
  const { part, track } = room;
  return part && track === c.track && part.a < clipEnd(c) && part.b > c.start ? part : {};
}

function tuneMessage(def, { voice, quiet, hum, wind, top }) {
  const above = Math.round(voice - quiet);
  const found = [above < 3 ? 'no pauses to tell noise by' : `the voice is ${above} dB above the noise`];
  if (hum) found.push(`${hum} Hz hum`);
  if (wind >= 40) found.push('wind');
  if (top) found.push('cut-off peaks');
  return `${def.name} set up for this clip. Heard: ${found.join(', ')}`;
}

function tuneButton(c, e) {
  const busy = tuning.has(e.id);
  const b = make('button', 'fx-tune', busy ? 'Listening…' : 'Set up from this clip');
  b.disabled = busy;
  b.title =
    'Listens to the clip and sets this effect up for it. Pick a part in the Sound panel to go by only that part';
  b.addEventListener('click', () => tuneEffect(c, e.id, true));
  return b;
}
