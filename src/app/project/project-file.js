'use strict';
// What a project file (.wavecut) holds: turning the edit into plain data and
// back. No page elements here (test/project-file.test.js). The file is JSON:
// { app, format, shape, media, folders, tracks, clips, luts, markers, marks, view }.
// A clip names its media by its place in the media list;
// text and shapes have none (null). src/main/project-files.js puts it on disk and
// adds where the media is, seen from the project file.
//
// Raise PROJECT_FORMAT only when an older app would misread the file. Things that
// are only added (a new field on a clip, track or effect) don't need it.
// 1: the first. 2: has text or shapes, which an app that knows only 1 would lose.
// 3: has clips at another speed, which older apps would play at the usual one.
const PROJECT_FORMAT = 3;
function formatFor(clips) {
  if (clips.some((c) => c.speed)) return 3;
  return clips.some(isMade) ? 2 : 1;
}

const isList = Array.isArray;
const isNumber = Number.isFinite;
const isThing = (x) => !!x && typeof x === 'object' && !isList(x);
const numberOr = (x, other) => (isNumber(x) ? x : other);

// ---------- Saving ----------

// The look files (color/lut.js) that these effects use.
const lutsUsed = (effects) =>
  effects
    .filter((e) => e.type === 'lut')
    .flatMap((e) => [e.params.look, ...(e.keys?.look || []).map((k) => k.v)])
    .filter(Boolean);

function packProject({ project, tl, media, folders, tracks, luts = new Map() }) {
  // Undo can bring back a clip whose media was taken out of the bin.
  const items = [...new Set([...media, ...tl.clips.filter((c) => !isMade(c)).map((c) => c.m)])];
  return {
    app: 'WaveCut Pro',
    format: formatFor(tl.clips),
    shape: { ...project },
    media: items.map((m) => ({
      path: m.path,
      name: m.name,
      kind: m.kind,
      folder: m.folder ?? null,
      markIn: m.markIn ?? null,
      markOut: m.markOut ?? null,
      beat: m.beat ?? null,
      info: m.info,
    })),
    folders: folders.map((f) => ({ ...f })),
    tracks: tracks.map((t) => ({ ...t })),
    clips: tl.clips.map(({ m, unknownEffects = [], ...c }) => ({
      ...c,
      media: m === MADE_MEDIA ? null : items.indexOf(m),
      effects: [...c.effects, ...unknownEffects],
    })),
    luts: [...new Set(tl.clips.flatMap((c) => lutsUsed(c.effects)))].map((id) => luts.get(id)).filter(Boolean),
    markers: [...tl.markers],
    marks: { in: tl.markIn, out: tl.markOut },
    view: { playhead: tl.playhead, zoom: tl.zoom },
  };
}

// The part of a project that counts as work: if this is the same, there is
// nothing to save. Moving the playhead or opening a folder doesn't count.
function projectWork(data) {
  return JSON.stringify({
    ...data,
    view: null,
    luts: null, // big, and clips name the ones they use
    media: data.media.map((m) => ({ ...m, info: null, beat: m.beat?.mine ? m.beat : null })),
    folders: data.folders.map((f) => ({ ...f, open: null })),
  });
}

// ---------- Opening ----------

// The app's name as projects store it: now, and before it was one word (0.8.0
// and earlier), so older projects still open.
const PROJECT_APPS = ['WaveCut Pro', 'Wave Cut Pro'];

// Checks a file's data and gives it back ready to use. Parts that make no sense
// are left out, so one bad entry doesn't lose the whole edit; `lost` counts the
// clips that went. `known` says which effects and transitions this app has.
function unpackProject(data, known) {
  if (!isThing(data) || !PROJECT_APPS.includes(data.app) || !isNumber(data.format))
    throw new Error("This isn't a WaveCut Pro project.");
  if (data.format > PROJECT_FORMAT)
    throw new Error('This project was made with a newer version of WaveCut Pro. Update the app to open it.');
  const list = (x) => (isList(x) ? x.filter(isThing) : []);
  const folders = readFolders(list(data.folders));
  // Places in this list matter to the clips, so nothing is dropped from it yet.
  const media = (isList(data.media) ? data.media : []).map((m) => readMediaItem(m, folders));
  const tracks = readTracks(list(data.tracks));
  if (!tracks.length) throw new Error('This project is damaged: it has no tracks.');
  const ids = new Set();
  const clips = list(data.clips)
    .map((c) => readClip(c, media, tracks, known))
    .filter((c) => c && !ids.has(c.id) && ids.add(c.id));
  const most = (key) => clips.reduce((n, c) => Math.max(n, c[key] || 0), 0);
  return {
    settings: readSettings(data.shape),
    media: media.filter(Boolean),
    folders,
    tracks,
    clips,
    luts: list(data.luts).filter(isLut),
    lost: list(data.clips).length - clips.length,
    markers: (isList(data.markers) ? data.markers : []).filter(isNumber),
    markIn: numberOr(data.marks?.in, null),
    markOut: numberOr(data.marks?.out, null),
    playhead: Math.max(0, numberOr(data.view?.playhead, 0)),
    zoom: Math.max(0.01, numberOr(data.view?.zoom, 60)),
    nextId: most('id') + 1,
    nextLink: most('link') + 1,
  };
}

function readFolders(list) {
  const folders = list
    .filter((f) => isNumber(f.id) && typeof f.name === 'string')
    .map((f) => ({ id: f.id, name: f.name, parent: f.parent ?? null, open: f.open !== false }));
  for (const f of folders) {
    // Climbing from any folder must reach the top level.
    let up = f;
    for (let i = 0; up && up.parent !== null && i <= folders.length; i++) up = folders.find((x) => x.id === up.parent);
    if (!up || up.parent !== null) f.parent = null;
  }
  return folders;
}

function readMediaItem(m, folders) {
  if (!isThing(m) || typeof m.path !== 'string' || !['video', 'audio', 'image'].includes(m.kind)) return null;
  return {
    path: m.path,
    name: String(m.name || m.path.split(/[\\/]/).pop()),
    kind: m.kind,
    info: isThing(m.info) ? m.info : null,
    error: null,
    missing: !!m.missing,
    folder: folders.some((f) => f.id === m.folder) ? m.folder : null,
    markIn: numberOr(m.markIn, null),
    markOut: numberOr(m.markOut, null),
    beat: readBeat(m.beat),
  };
}

// A song's tempo (sound/tempo.js); without one it is found again when wanted.
function readBeat(b) {
  if (!isThing(b) || ![b.bpm, b.first, b.sure].every(isNumber)) return null;
  return { bpm: b.bpm, first: b.first, sure: b.sure, ...(b.mine && { mine: true }) };
}

function readTracks(list) {
  const ids = new Set();
  return list.filter(
    (t) =>
      typeof t.id === 'string' &&
      /^[VA]\d+$/.test(t.id) &&
      t.kind === (t.id[0] === 'V' ? 'video' : 'audio') &&
      !ids.has(t.id) &&
      ids.add(t.id),
  );
}

// When a caption's words were said (shapes/word-times.js).
function readCaption(caption) {
  const said = isList(caption.said) ? caption.said : [];
  const makesSense = (w) => isList(w) && typeof w[0] === 'string' && isNumber(w[1]);
  return { ...caption, said: said.filter(makesSense) };
}

// What only some clips have.
function readExtras(clip) {
  if (!isSpeed(clip.speed)) delete clip.speed;
  if (clip.caption) clip.caption = readCaption(clip.caption);
}

function readClip({ media: place, ...c }, media, tracks, known) {
  const m = place === null ? MADE_MEDIA : media[place];
  if (!m || !m.info || !tracks.some((t) => t.id === c.track)) return null;
  if (![c.id, c.start, c.in, c.out].every(isNumber) || c.out <= c.in) return null;
  const effects = (isList(c.effects) ? c.effects : []).filter((e) => isThing(e) && isThing(e.params));
  if (place === null && !effects.some((e) => known.layer(e.type))) return null;
  // Effects from a newer app are set aside, and written back when saving.
  const unknownEffects = effects.filter((e) => !known.effect(e.type));
  const clip = {
    ...c,
    m,
    start: Math.max(0, c.start),
    effects: effects.filter((e) => known.effect(e.type)),
    tin: numberOr(c.tin, 0),
    tout: numberOr(c.tout, 0),
    ...(unknownEffects.length && { unknownEffects }),
  };
  readExtras(clip);
  for (const kind of ['tinKind', 'toutKind']) if (clip[kind] && !known.transition(clip[kind])) clip[kind] = 'dissolve';
  return clip;
}
