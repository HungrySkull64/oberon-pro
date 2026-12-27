'use strict';
// Puts a project's data into the window in place of what was there, and takes
// the window's work out as data (project-file.js says what's in it).
function packWork() {
  putAway();
  return packProject({ sequences, now: stage.now, media, folders: binFolders, luts: lutShelf, reels: reelShelf });
}

const KNOWN_PARTS = {
  effect: (type) => EFFECT_BY_TYPE.has(type),
  fitting: fittingEffect,
  layer: (type) => EFFECT_BY_TYPE.get(type)?.kind === 'layer',
  transition: (type) => TRANSITION_BY_TYPE.has(type) || type === 'beat',
};

// Puts an unpacked project in place, without showing it.
function placeWork(p) {
  // New ids, so they can't clash with effects made later.
  const withEffects = p.sequences.flatMap((s) => [...s.work.clips, ...s.tracks, s.settings]);
  for (const x of withEffects) if (x.effects) x.effects = x.effects.map((e) => ({ ...e, id: nextEffectId++ }));
  for (const s of p.sequences) s.tracks = wholeTracks(s.tracks);
  for (const lut of p.luts) shelveLut(lut);
  clearReels();
  for (const reel of p.reels) shelveReel(reel);
  media.splice(0, media.length, ...p.media);
  binFolders.splice(0, binFolders.length, ...p.folders);
  sequences.splice(0, sequences.length, ...p.sequences);
  bringOn(p.now);
  measureSequences();
}

// Shows a project. Throws, with nothing changed, if the data isn't one.
function loadWork(data) {
  const p = unpackProject(data, KNOWN_PARTS);
  activeMode().pause();
  closeSource();
  clipboard = [];
  Object.assign(bin, { picked: new Set(), last: null, renaming: null });
  placeWork(p);
  renderLooks();
  showStage();
  for (const m of media) if (!m.missing) readMedia(m);
  return p;
}
