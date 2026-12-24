'use strict';
// What can be done with sequences: opening, adding, copying, naming and deleting
// them, and putting selected clips in one of their own.

// The whole window catches up with the sequence on stage.
function showStage() {
  exactProg.shown = null;
  Object.assign(room, { part: null, shown: '' });
  setMode('timeline');
  showSettings();
  timelineChanged();
  followPlayhead();
  renderSequences();
  renderBin();
}

// Opens a sequence on the timeline.
function showSequence(s) {
  if (s === stage.now || drag) return; // a drag holds clips of the one that is open
  activeMode().pause();
  putAway();
  bringOn(s);
  s.open = true;
  measureSequences();
  showStage();
}

function newSequence(folder = null) {
  showSequence(addSequence(nextSequenceName(), { folder }));
  setStatusHint(`${stage.now.name} is open. Drag another sequence from Media onto it to place that inside`);
}

function duplicateSequence(s) {
  putAway();
  const { clips, markers, markIn, markOut, zoom, nextId, nextLink } = s.work;
  const copy = addSequence(freeSequenceName(`${s.name} copy`), {
    folder: s.folder,
    settings: { ...s.settings },
    tracks: s.tracks.map((t) => ({ ...t })),
    work: {
      ...emptyWork(),
      ...{ clips: clips.map((c) => ({ ...c })), markers: [...markers], markIn, markOut, zoom, nextId, nextLink },
    },
  });
  showSequence(copy);
}

function renameSequence(s, name) {
  s.name = freeSequenceName(name, s);
  renderSequences();
  renderBin();
  renderClips();
}

// Takes its tab away; it stays in Media.
function closeSequence(s) {
  const tabs = openSequences();
  if (tabs.length < 2) return;
  if (s === stage.now) showSequence(tabs[tabs.indexOf(s) + 1] || tabs[tabs.indexOf(s) - 1]);
  s.open = false;
  renderSequences();
}

async function deleteSequence(s) {
  const [user] = usesOf(s);
  if (sequences.length < 2) setStatusHint('Keep at least one sequence');
  else if (user) setStatusHint(`${s.name} is placed in ${user.name}. Take it out there first`);
  else if (!clipsOf(s).length || (await ob.project.askDelete(s.name))) {
    if (s === stage.now) showSequence(openSequences().find((x) => x !== s) || sequences.find((x) => x !== s));
    sequences.splice(sequences.indexOf(s), 1);
    renderSequences();
    renderBin();
  }
}

// ---------- A sequence made of clips ----------

// Puts the selected clips in a new sequence, which takes their place.
function sequenceFromSelection() {
  const picked = withLinked(selectedClips()).filter(unlocked);
  if (!picked.length) {
    setStatusHint('Select the clips to put in a sequence of their own first');
    return;
  }
  const before = snapshot();
  const from = Math.min(...picked.map((c) => c.start));
  const to = Math.max(...picked.map(clipEnd));
  const openings = picked.filter((c) => c.tin > 0 && c.start === from && !picked.includes(prevAdjacent(c)));
  const leading = openings.filter(prevAdjacent).map((c) => ({ ...c }));
  tl.clips = tl.clips.filter((c) => !picked.includes(c));
  const places = placesFor(picked, from, to);
  if (!places) {
    restore(before);
    setStatusHint('There is no free track to put the sequence on');
    return;
  }
  commit(before);
  const s = addSequence(nextSequenceName(), {
    settings: { ...project, volume: 0, mono: false, effects: [] },
    // The track it is placed on goes on doing to it what it did to the clips.
    tracks: TRACKS.map((t) => ({ ...(t.id === (places.audio || places.video) ? plainStrip(t) : t), lock: false })),
    work: { ...emptyWork(), clips: movedInto(picked, from, leading), nextId: tl.nextId, nextLink: tl.nextLink },
  });
  measureSequences();
  tl.clips.push(...sequenceClips(s, places, from, leading));
  tl.selected = new Set(tl.clips.filter((c) => c.m === s).map((c) => c.id));
  timelineChanged();
  renderSequences();
  renderBin();
  setStatusHint(`Those clips are now ${s.name}. Double-click it to open it`);
}

// The clips as they are inside. A crossfade from a clip that stays outside now
// belongs to the sequence.
const movedInto = (clips, from, leading) =>
  clips.map((c) => ({
    ...c,
    start: snapFrame(c.start - from),
    ...(leading.some((x) => x.id === c.id) && { tin: 0 }),
  }));

// Where the sequence goes: { video, audio }, each the lowest of the clips' own
// tracks with room for it, else another one. null: there is none.
function placesFor(clips, from, to) {
  const isFree = (id) =>
    !trackLocked(id) && !tl.clips.some((c) => c.track === id && c.start < to - 1e-9 && clipEnd(c) > from + 1e-9);
  const places = {};
  for (const kind of ['video', 'audio']) {
    const own = clips.map((c) => c.track).filter((id) => trackKind(id) === kind);
    if (!own.length) continue;
    own.sort((a, b) => trackNumber(a) - trackNumber(b));
    places[kind] = own.find(isFree) || (kind === 'video' ? trackOnTop(from, to) : freeSoundTrack(isFree));
    if (!places[kind]) return null;
  }
  return places;
}

function freeSoundTrack(isFree) {
  const free = tracksOf('audio').find((t) => isFree(t.id));
  if (free) return free.id;
  return addTrack('audio') ? tracksOf('audio').pop().id : null;
}

function sequenceClips(s, { video, audio }, from, leading) {
  const base = newClip(s, video || audio, from, 0, s.info.duration);
  const clips = video && audio ? linkedPair(base, audio) : [{ ...base, use: video ? 'video' : 'audio' }];
  for (const c of clips) {
    const first = leading.find((x) => x.track === c.track);
    for (const key of ['tin', 'tinKind', 'tinDir', 'tinSet', 'tinPace', 'tinAt'])
      if (first?.[key] !== undefined) c[key] = first[key];
  }
  return clips;
}
