'use strict';
// Puts a project's data into the window in place of what was there, and takes
// the window's work out as data (project-file.js says what's in it).
const packWork = () => packProject({ project, tl, media, folders: binFolders, tracks: TRACKS, luts: lutShelf });

const KNOWN_PARTS = {
  effect: (type) => EFFECT_BY_TYPE.has(type),
  layer: (type) => EFFECT_BY_TYPE.get(type)?.kind === 'layer',
  transition: (type) => TRANSITION_BY_TYPE.has(type) || type === 'beat',
};

// Shows a project. Throws, with nothing changed, if the data isn't one.
function loadWork(data) {
  const p = unpackProject(data, KNOWN_PARTS);
  // New ids, so they can't clash with effects made later.
  for (const c of p.clips) c.effects = c.effects.map((e) => ({ ...e, id: nextEffectId++ }));
  for (const lut of p.luts) shelveLut(lut);
  activeMode().pause();
  closeSource();
  exactProg.shown = null;
  clipboard = [];
  media.splice(0, media.length, ...p.media);
  binFolders.splice(0, binFolders.length, ...p.folders);
  Object.assign(bin, { picked: new Set(), last: null, renaming: null });
  setTracks(p.tracks);
  const { clips, markers, markIn, markOut, playhead, zoom, nextId, nextLink } = p;
  Object.assign(tl, { clips, markers, markIn, markOut, playhead, zoom, nextId, nextLink });
  Object.assign(tl, { selected: new Set(), undo: [], redo: [] });
  setMode('timeline');
  Object.assign(project, p.settings);
  showSettings();
  timelineChanged();
  renderBin();
  followPlayhead();
  for (const m of media) if (!m.missing) readMedia(m);
  return p;
}
