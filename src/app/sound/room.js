'use strict';
// The Sound panel: a big, zoomable waveform of one track's sound (or of the clip
// open from the media bin), to listen to closely and edit by parts. This file
// holds what it shows: which sound, how far zoomed, and the part picked out.
// room-draw.js draws it, room-mouse.js handles the mouse and keys, actions.js has
// its buttons, and part-edits.js makes the changes.

const room = {
  track: null, // the audio track shown
  part: null, // { a, b } picked out, in timeline seconds
  from: 0, // seconds at the left edge
  zoom: 50, // pixels per second
  loop: false,
  playing: null, // the part being played: { a, b, started }
  shown: '', // what the view was last fitted to
};

const ROOM_ZOOM = { least: 0.05, most: 4000 };
const roomEl = $('snd-view');
const roomOpen = () => roomEl.clientWidth > 0;

// The media open from the bin, when the viewer shows that; else null.
const roomSource = () => (view.mode === 'source' && src.m?.info?.audio ? src.m : null);

// The clips shown. Media from the bin is shown as one clip from end to end.
function roomClips() {
  const m = roomSource();
  if (m) return [{ m, start: 0, in: 0, out: mediaLength(m), effects: [], tin: 0, tout: 0 }];
  return tl.clips.filter((c) => c.track === room.track && takesEffects(c, 'audio')).sort((a, b) => a.start - b.start);
}

const roomClipAt = (t) => roomClips().find((c) => isAt(c, t));

// Shows the selected clip's track, or stays on the last one while it has sound.
function followSelection() {
  const heard = (c) => c && takesEffects(c, 'audio');
  const [c] = selectedClips()
    .map((x) => (heard(x) ? x : linkedClip(x)))
    .filter(heard);
  const track = c?.track ?? (tl.clips.some((x) => x.track === room.track && heard(x)) ? room.track : null);
  const next = track ?? tl.clips.find(heard)?.track ?? null;
  if (next !== room.track) room.part = null;
  room.track = next;
}

// ---------- The part picked out ----------

// For media from the bin it is the In and Out marks, so Insert and Overwrite use it.
function roomPart() {
  const m = roomSource();
  if (!m) return room.part;
  if (m.markIn == null && m.markOut == null) return null;
  return { a: m.markIn ?? 0, b: m.markOut ?? mediaLength(m) };
}

function setRoomPart(a, b) {
  const part = b - a > 0.001 ? { a: Math.max(0, a), b } : null;
  const m = roomSource();
  if (m) {
    m.markIn = part && part.a;
    m.markOut = part && Math.min(part.b, mediaLength(m));
    refreshTransport();
  } else room.part = part;
  renderRoom();
}

// The clip last picked out on the track shown, or the one at the playhead.
function roomClip() {
  const clips = roomClips();
  return clips.find((c) => tl.selected.has(c.id)) || clips.find((c) => isAt(c, tl.playhead)) || clips[0];
}

// What an edit works on: the part picked out, or the whole of the picked clip.
function partOrClip() {
  const c = roomClip();
  return room.part || (c && { a: c.start, b: clipEnd(c) });
}

// ---------- Zooming ----------

const roomX = (t) => (t - room.from) * room.zoom;
const roomT = (x) => room.from + x / room.zoom;

function showInRoom(a, b) {
  const width = Math.max(50, roomEl.clientWidth);
  room.zoom = Math.max(ROOM_ZOOM.least, Math.min(ROOM_ZOOM.most, (width * 0.96) / Math.max(0.01, b - a)));
  room.from = a - (width * 0.02) / room.zoom;
  renderRoom();
}

// Fits the part, or if it already fits (or there is none) everything.
function fitRoom(all) {
  const clips = roomClips();
  if (!clips.length) return;
  const part = !all && roomPart();
  if (part) showInRoom(part.a, part.b);
  else showInRoom(clips[0].start, Math.max(...clips.map(clipEnd)));
}

function zoomRoom(by, x = roomEl.clientWidth / 2) {
  const t = roomT(x);
  room.zoom = Math.max(ROOM_ZOOM.least, Math.min(ROOM_ZOOM.most, room.zoom * by));
  room.from = t - x / room.zoom;
  renderRoom();
}

// ---------- Playing a part ----------

function playRoom() {
  const mode = activeMode();
  if (mode.playing()) {
    room.playing = null;
    mode.pause();
    return;
  }
  const part = roomPart();
  if (part) {
    room.playing = { ...part, started: false };
    mode.seek(part.a);
  }
  mode.play();
}

// Called on every frame: stops at the end of the part, or goes round again.
function watchRoomPart() {
  const p = room.playing;
  if (!p) return;
  const mode = activeMode();
  if (mode.playing()) p.started = true;
  else if (p.started) room.playing = null; // stopped by hand
  if (!p.started || mode.time() < p.b) return;
  mode.pause();
  mode.seek(p.a);
  room.playing = null;
  if (room.loop) playRoom();
}

// ---------- Opening it ----------

// Opens the panel on a clip's sound (or on whatever is selected).
function openSoundPanel(c) {
  const sound = c && !takesEffects(c, 'audio') ? linkedClip(c) : c;
  if (sound) {
    setMode('timeline');
    tl.selected = new Set(withLinked([sound]).map((x) => x.id));
    renderTimeline();
    renderEffects();
  }
  showPanel('sound');
  renderRoom();
  if (sound) showInRoom(sound.start, clipEnd(sound));
}

// Double-clicking a sound on the timeline opens it here.
lanesEl.addEventListener('dblclick', (e) => {
  const lane = laneAt(e.clientY);
  if (tl.tool !== 'select' || !lane || trackKind(lane) !== 'audio') return;
  const c = tl.clips.find((x) => x.track === lane && isAt(x, timeAtX(e.clientX)));
  if (c) openSoundPanel(c);
});
