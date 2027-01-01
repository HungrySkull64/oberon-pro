'use strict';
// What a project file (.oberon) holds: turning the edit into plain data and
// back. No page elements here (test/project-file.test.js). The file is JSON:
// { app, format, media, folders, luts, reels } and the sequence:
// { name, shape, tracks, clips, markers, marks, view }. A project with more of them
// has { sequences, now } instead: a list of those, each with { id, folder, open } too,
// and the id of the one on stage.
// A clip names its media by its place in the media list; text and shapes have none
// (null), and a sequence placed in another is named by its id (`sequence`).
// src/main/project-files.js puts it on disk, and takes out in which folders the media is.
//
// Raise PROJECT_FORMAT only when an older app would misread the file. Things that
// are only added (a new field on a clip, track or effect) don't need it.
// 1: the first. 2: has text or shapes, which an app that knows only 1 would lose.
// 3: has clips at another speed, which older apps would play at the usual one.
// 4: has more than one sequence, which older apps would not find.
// 5: has clips that play backwards or change speed, or uses the mixer (mixer/strips.js),
//    which older apps would leave out.
// 6: has an effect kept to a drawn area, which older apps would put on the whole picture.
const PROJECT_FORMAT = 6;
const playsOddly = (c) => c.ramp || c.back;
const usesDrawnArea = (c) =>
  c.effects.some((e) => e.params.area === 'drawn' || (e.keys?.area || []).some((k) => k.v === 'drawn'));
function formatFor(sequences) {
  if (sequences.some((s) => s.work.clips.some(usesDrawnArea))) return 6;
  if (sequences.some((s) => s.work.clips.some(playsOddly) || usesMixer(s.tracks, s.settings))) return 5;
  if (sequences.length > 1) return 4;
  const [{ work }] = sequences;
  if (work.clips.some((c) => c.speed)) return 3;
  return work.clips.some(isMade) ? 2 : 1;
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

// The outlines (subject/reel.js) that these effects use.
const reelsUsed = (effects) => effects.map((e) => e.params.reel).filter(Boolean);

// A track or the whole mix, with the effects on its strip.
const packStrip = ({ unknownEffects = [], ...strip }) => ({
  ...strip,
  ...(isList(strip.effects) && { effects: [...strip.effects, ...unknownEffects] }),
});

// One sequence. `items`: the project's media.
const packSequence = ({ name, settings, tracks, work }, items) => ({
  name,
  shape: packStrip(settings),
  tracks: tracks.map(packStrip),
  clips: work.clips.map(({ m, unknownEffects = [], ...c }) => ({
    ...c,
    media: m === MADE_MEDIA || isSequence(m) ? null : items.indexOf(m),
    ...(isSequence(m) && { sequence: m.id }),
    effects: [...c.effects, ...unknownEffects],
  })),
  markers: [...work.markers],
  marks: { in: work.markIn, out: work.markOut },
  view: { playhead: work.playhead, zoom: work.zoom },
});

// `sequences`: as they are off the stage (putAway in sequences/sequences.js).
function packProject({ sequences, now, media, folders, luts = new Map(), reels = new Map() }) {
  const clips = sequences.flatMap((s) => s.work.clips);
  // Undo can bring back a clip whose media was taken out of the bin.
  const items = [...new Set([...media, ...clips.map((c) => c.m).filter((m) => m !== MADE_MEDIA && !isSequence(m))])];
  const packed = sequences.map((s) => packSequence(s, items));
  const kits = sequences.flatMap(({ settings }) => (settings.kit ? [{ effects: settings.kit.grade }] : []));
  return {
    app: 'Oberon Pro',
    format: formatFor(sequences),
    bothSides: true, // made since sounds show left and right (see tallEnough)
    media: items.map((m) => ({
      path: m.path,
      known: m.known || [],
      name: m.name,
      kind: m.kind,
      folder: m.folder ?? null,
      markIn: m.markIn ?? null,
      markOut: m.markOut ?? null,
      beat: m.beat ?? null,
      info: m.info,
    })),
    folders: folders.map((f) => ({ ...f })),
    luts: [...new Set([...clips, ...kits].flatMap((x) => lutsUsed(x.effects)))]
      .map((id) => luts.get(id))
      .filter(Boolean),
    reels: [...new Set(clips.flatMap((c) => reelsUsed(c.effects)))].map((id) => reels.get(id)).filter(Boolean),
    ...(sequences.length > 1
      ? { sequences: packed.map((p, i) => ({ ...idOf(sequences[i]), ...p })), now: now.id }
      : packed[0]),
  };
}
const idOf = ({ id, folder, open }) => ({ id, folder, open });

// The part of a project that counts as work: if this is the same, there is
// nothing to save. Moving the playhead or opening a folder or tab doesn't count.
function projectWork(data) {
  return JSON.stringify({
    ...data,
    view: null,
    ...(data.sequences && { sequences: data.sequences.map((s) => ({ ...s, view: null, open: null })), now: null }),
    luts: null, // big, and clips name the ones they use
    reels: null, // the same
    media: data.media.map((m) => ({ ...m, known: null, info: null, beat: m.beat?.mine ? m.beat : null })),
    folders: data.folders.map((f) => ({ ...f, open: null })),
  });
}

// ---------- Opening ----------

// The app's name as projects store it: now, and the two it had before (up to
// 1.0.1 and up to 0.8.0), so older projects still open.
const PROJECT_APPS = ['Oberon Pro', 'WaveCut Pro', 'Wave Cut Pro'];

// Checks a file's data and gives it back ready to use. Parts that make no sense
// are left out, so one bad entry doesn't lose the whole edit; `lost` counts the
// clips that went. `known` says which effects and transitions this app has.
function unpackProject(data, known) {
  if (!isThing(data) || !PROJECT_APPS.includes(data.app) || !isNumber(data.format))
    throw new Error("This isn't an Oberon Pro project.");
  if (data.format > PROJECT_FORMAT)
    throw new Error('This project was made with a newer version of Oberon Pro. Update the app to open it.');
  const folders = readFolders(thingsIn(data.folders));
  // Places in this list matter to the clips, so nothing is dropped from it yet.
  const media = (isList(data.media) ? data.media : []).map((m) => readMediaItem(m, folders));
  const parts = isList(data.sequences) ? thingsIn(data.sequences) : [data];
  if (!parts.length) throw new Error('This project is damaged: it has no sequences.');
  const sequences = readSequences(parts, folders);
  let lost = 0;
  sequences.forEach((s, i) => {
    readWork(s, parts[i], { media, sequences }, known);
    if (!data.bothSides) s.tracks.forEach(tallEnough);
    lost += thingsIn(parts[i].clips).length - s.work.clips.length;
  });
  dropLoops(sequences);
  dropTooDeep(sequences);
  return {
    sequences,
    now: sequences.find((s) => s.id === data.now) || sequences[0],
    media: media.filter(Boolean),
    folders,
    luts: thingsIn(data.luts).filter(isLut),
    reels: thingsIn(data.reels).filter(isReel),
    lost,
  };
}

const thingsIn = (x) => (isList(x) ? x.filter(isThing) : []);

// The sequences without their clips, which may name any of them.
function readSequences(parts, folders) {
  const ids = new Set();
  return parts.map((part, i) => {
    let id = Number.isInteger(part.id) && part.id > 0 ? part.id : i + 1;
    while (ids.has(id)) id++;
    ids.add(id);
    return makeSequence(id, typeof part.name === 'string' && part.name ? part.name : `Sequence ${id}`, {
      folder: folders.some((f) => f.id === part.folder) ? part.folder : null,
      open: part.open !== false,
    });
  });
}

function readWork(s, part, places, known) {
  s.settings = { ...readSettings(part.shape), ...readEffects(part.shape?.effects, known) };
  s.settings.kit = readKit(part.shape?.kit, known);
  s.tracks = readTracks(thingsIn(part.tracks)).map((t) => readStrip(t, known));
  if (!s.tracks.length) throw new Error('This project is damaged: it has no tracks.');
  const ids = new Set();
  const clips = thingsIn(part.clips)
    .map((c) => readClip(c, places, s.tracks, known))
    .filter((c) => c && !ids.has(c.id) && ids.add(c.id));
  const most = (key) => clips.reduce((n, c) => Math.max(n, c[key] || 0), 0);
  Object.assign(s.work, {
    clips,
    markers: (isList(part.markers) ? part.markers : []).filter(isMoment),
    markIn: numberOr(part.marks?.in, null),
    markOut: numberOr(part.marks?.out, null),
    playhead: within(numberOr(part.view?.playhead, 0), [0, LONGEST]),
    zoom: within(numberOr(part.view?.zoom, 60), [0.01, 1e4]),
    nextId: most('id') + 1,
    nextLink: most('link') + 1,
  });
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

// Is this what the engine says about a file? Sizes and rates are divided by.
function isInfo(info) {
  if (!isThing(info)) return false;
  const { duration = null, video, audio } = info;
  const above0 = (n) => isNumber(n) && n > 0;
  if (video && ![video.width, video.height, video.fpsNum, video.fpsDen].every(above0)) return false;
  if (audio && !isThing(audio)) return false;
  return duration === null || (isMoment(duration) && duration >= 0);
}

function readMediaItem(m, folders) {
  if (!isThing(m) || typeof m.path !== 'string' || !['video', 'audio', 'image'].includes(m.kind)) return null;
  return {
    path: m.path,
    known: isList(m.known) ? m.known : [], // see src/main/project-files.js
    name: String(m.name || m.path.split(/[\\/]/).pop()),
    kind: m.kind,
    info: isInfo(m.info) ? m.info : null,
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
  if (!isThing(b) || ![b.bpm, b.first, b.sure].every(isMoment)) return null;
  if (b.bpm !== 0 && (b.bpm < 10 || b.bpm > 1000)) return null; // 0: it has none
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

// Up to 1.4.1 sounds were drawn as one wave, on tracks that started out lower. One still at
// that height gets the room for left and right that a new one has.
const OLD_START_HEIGHT = 54;
function tallEnough(track) {
  if (track.kind === 'audio' && track.h === OLD_START_HEIGHT) track.h = TRACK_HEIGHT.start.audio;
}

// What a track's strip holds (mixer/strips.js); what makes no sense is left out.
function readStrip(track, known) {
  const { level, pan, duck, effects, ...t } = track;
  if (effects) Object.assign(t, readEffects(effects, known));
  if (isNumber(level)) t.level = within(level, STRIP_LEVELS);
  if (isNumber(pan)) t.pan = within(pan, [-100, 100]);
  if (isThing(duck) && typeof duck.under === 'string' && isNumber(duck.by) && duck.back > 0) t.duck = duck;
  return t;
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
  if (!isRamp(clip.ramp)) delete clip.ramp;
  if (clip.back !== true) delete clip.back;
  if (clip.smooth !== true) delete clip.smooth;
  if (clip.caption) clip.caption = readCaption(clip.caption);
  if (!isList(clip.followed)) delete clip.followed; // see subject/stick.js
}

// What a clip shows. A sequence's length isn't known until all of them are read.
function mediaOfClip(place, sequence, { media, sequences }) {
  if (sequence !== undefined) return sequences.find((s) => s.id === sequence);
  const m = place === null ? MADE_MEDIA : media[place];
  return m?.info ? m : null;
}

// Effects from a newer app are set aside, and written back when saving.
function readEffects(list, known) {
  const effects = (isList(list) ? list : []).filter((e) => isThing(e) && isThing(e.params));
  return {
    effects: effects.filter((e) => known.effect(e.type)).map(known.fitting),
    unknownEffects: effects.filter((e) => !known.effect(e.type)),
  };
}

function readClip({ media: place, sequence, ...c }, places, tracks, known) {
  const m = mediaOfClip(place, sequence, places);
  if (!m || !tracks.some((t) => t.id === c.track)) return null;
  if (!isNumber(c.id) || ![c.start, c.in, c.out].every(isMoment) || c.out <= c.in) return null;
  const { effects, unknownEffects } = readEffects(c.effects, known);
  if (isMade({ m }) && ![...effects, ...unknownEffects].some((e) => known.layer(e.type))) return null;
  const clip = {
    ...c,
    m,
    start: Math.max(0, c.start),
    effects,
    tin: isMoment(c.tin) ? c.tin : 0,
    tout: isMoment(c.tout) ? c.tout : 0,
    ...(unknownEffects.length && { unknownEffects }),
  };
  readExtras(clip);
  for (const kind of ['tinKind', 'toutKind']) if (clip[kind] && !known.transition(clip[kind])) clip[kind] = 'dissolve';
  return clip;
}
