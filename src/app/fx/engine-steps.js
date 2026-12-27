'use strict';
// What the engine needs to know to put a sound effect on a piece of sound, in flat lists, as
// every piece asks for it anew.

const PLACES_BEFORE = 1024; // samples before the sound that places are given for, and
const PLACES_STEP = 64; // from one place to the next: the same numbers as in the engine's mod.rs

// Effect e over the `frames` sample frames that start at media time t, after effects that hold
// sound back by `late` seconds.
function engineStep(e, { frames, t, late, keyTime }) {
  const { lists, places } = EFFECT_BY_TYPE.get(e.type);
  const block = e.keys ? KEYED_BLOCK : 0;
  const all = Array.from({ length: block ? Math.ceil(frames / block) : 1 }, (_, i) =>
    paramsAt(e, block && keyTime((i * block) / FX_RATE - late)),
  );
  const named = (type) => Object.keys(all[0]).filter((key) => typeof all[0][key] === type);
  const [names, wordNames] = [named('number'), named('string')];
  return {
    ...{ id: e.id, kind: e.type, t: t - late, block, names, wordNames },
    numbers: Float64Array.from(all.flatMap((p) => names.map((key) => p[key]))),
    words: all.flatMap((p) => wordNames.map((key) => p[key])),
    lists: lists ? lists(all[0]) : {},
    places: places && placesOf(frames, (n) => keyTime(n / FX_RATE - late)),
  };
}

// Where in the recording the sound is from, now and then: at(sample frame).
const placesOf = (frames, at) =>
  Float64Array.from({ length: Math.ceil((PLACES_BEFORE + frames) / PLACES_STEP) + 1 }, (_, i) =>
    at(i * PLACES_STEP - PLACES_BEFORE),
  );
