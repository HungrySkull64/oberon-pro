'use strict';
// The mixer's strips as data: one for each track with sound, and one for the whole mix.
// A strip has a fader, left or right, and effects of its own, which work on everything
// that passes through it. No page elements here (test/mixer.test.js).
//
// They are kept on the track itself (level, pan, effects, duck) and for the whole mix in
// the project's settings (volume, effects), so undo and saving take them along. What was
// never touched isn't there. As with clips, a list of effects is always replaced, never
// changed in place. Keyframes on a strip are at seconds of the timeline.
//
//   duck: { under, by, back }   goes down by `by` dB while there is sound on the track
//         `under`, and takes `back` ms to come up again

const MIX = 'mix'; // the strip of the whole mix
const NO_EFFECTS = [];
const STRIP_LEVELS = [-60, 12]; // dB; all the way down is silent
const DUCK_START = { by: 12, back: 600 };

const stripOf = (id) => (id === MIX ? project : trackById(id));
const stripEffects = (id) => stripOf(id)?.effects || NO_EFFECTS;
const stripName = (id) => (id === MIX ? 'Whole mix' : trackLabel(trackById(id)));
const stripLevel = (id) => (id === MIX ? project.volume : trackById(id).level || 0);
const levelRange = (id) => (id === MIX ? VOLUME_RANGE : STRIP_LEVELS);

function setStripLevel(id, db) {
  const level = Math.round(within(db, levelRange(id)) * 10) / 10;
  if (id === MIX) project.volume = level;
  else trackById(id).level = level;
}
const setStripPan = (id, pan) => (trackById(id).pan = Math.round(within(pan, [-100, 100])));

// The track that this one makes way for, if it still exists.
const duckOf = (t) => (t.duck && t.duck.under !== t.id && trackById(t.duck.under) ? t.duck : null);

// How much of the left and the right of a track is heard.
function stripGains(t) {
  const level = t.level || 0;
  if (!trackHeard(t.id) || level <= STRIP_LEVELS[0]) return [0, 0];
  // The near side stays put, the far side drops away, as in the Pan effect.
  const side = (x) => (x > 0 ? Math.cos((x * Math.PI) / 2) : 1);
  const pan = (t.pan || 0) / 100;
  return [dbGain(level) * side(pan), dbGain(level) * side(-pan)];
}

const canSound = (c) => !!c.m.info?.audio && c.use !== 'video';

// The tracks with something to hear. A video's own sound can be on a video track.
const soundingTracks = () => {
  const used = new Set(tl.clips.filter(canSound).map((c) => c.track));
  return TRACKS.filter((t) => used.has(t.id));
};
// Those with a strip in the mixer: an empty one only if it was set up already.
const mixerTracks = () => {
  const sounding = new Set(soundingTracks());
  return TRACKS.filter((t) => sounding.has(t) || (t.kind === 'audio' && !plainStrip(t)));
};

// A strip in the shape of a clip as long as the edit, so the Adjust panel and keyframes
// work on it as they do on clips.
function stripClip(id) {
  return {
    ...{ id: `strip ${id}`, strip: id, track: id, start: 0, in: 0, tin: 0, tout: 0 },
    m: { name: stripName(id), kind: 'audio', info: { audio: {} } },
    get out() {
      return Math.max(1, tlDuration());
    },
    get effects() {
      return stripEffects(id);
    },
    set effects(list) {
      stripOf(id).effects = list;
    },
  };
}

// A copy of a track with nothing on its strip.
function plainStrip(t) {
  const plain = { ...t };
  for (const field of ['level', 'pan', 'effects', 'duck']) delete plain[field];
  return plain;
}

// Does the mixer change anything? An older app would leave that out.
const usesMixer = (tracks, settings) =>
  !!settings.effects?.length || tracks.some((t) => t.effects?.length || t.level || t.pan || t.duck);

// ---------- Faders ----------

const FADER_CURVE = 1.6; // more of its way for the levels used most

// How far up a fader or its meter a level is (0..1), and the level at a place on it.
const faderPlace = (db) => {
  const [least, most] = STRIP_LEVELS;
  return 1 - Math.pow(within((most - db) / (most - least), [0, 1]), 1 / FADER_CURVE);
};
const faderLevel = (place) => {
  const [least, most] = STRIP_LEVELS;
  return most - (most - least) * Math.pow(1 - within(place, [0, 1]), FADER_CURVE);
};
const levelText = (db) => (db <= STRIP_LEVELS[0] ? 'Off' : `${db > 0 ? '+' : ''}${db.toFixed(1)}`);
