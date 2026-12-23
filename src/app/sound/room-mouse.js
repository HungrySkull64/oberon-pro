'use strict';
// The mouse and keys in the Sound panel: drag to pick out a part, drag its edges
// to adjust it, click to move the playhead, scroll, zoom, and change the part's
// volume by its handle.
let roomDrag = null; // { fixed: the end that stays, x: where it began, moved }
const ROOM_GRAB = 6; // px from an edge that takes hold of it

const roomMouseX = (e) => e.clientX - roomEl.getBoundingClientRect().left;
const roomMouseY = (e) => e.clientY - roomEl.getBoundingClientRect().top;

// Pulls a time onto a beat, a clip's edge or the playhead if one is close.
function snapInRoom(t) {
  if (!tl.snap) return Math.max(0, t);
  const near = [activeMode().time()];
  for (const c of roomClips()) {
    near.push(c.start, clipEnd(c));
    const beat = steadyBeat(c.m);
    if (!beat || t < visibleFrom(c) || t > visibleTo(c)) continue;
    const parts = bentParts(c);
    const len = 60 / beat.bpm;
    const n = Math.round((soundTime(c, t, parts) - beat.first) / len);
    // Only where the beats are far enough apart to leave room between them.
    if (len * room.zoom >= 24) near.push(timeOfSound(c, beat.first + n * len, parts));
  }
  const best = near.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
  return Math.max(0, Math.abs(best - t) * room.zoom < 8 ? best : t);
}

function partEdgeAt(x) {
  const part = roomPart();
  if (!part) return null;
  const off = (t) => Math.abs(roomX(t) - x);
  if (Math.min(off(part.a), off(part.b)) > ROOM_GRAB) return null;
  return off(part.a) < off(part.b) ? 'a' : 'b';
}

// ---------- Picking out a part ----------

roomEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target === $('snd-gain') || !roomClips().length) return;
  roomEl.focus();
  roomEl.setPointerCapture(e.pointerId);
  const x = roomMouseX(e);
  if (e.offsetY < ROOM_RULER && e.target === roomCanvas) {
    roomDrag = { head: true };
    seekInRoom(x);
    return;
  }
  const part = roomPart();
  const edge = partEdgeAt(x);
  if (edge) roomDrag = { fixed: edge === 'a' ? part.b : part.a, x, moved: true };
  else if (e.shiftKey && part) roomDrag = { fixed: roomT(x) < (part.a + part.b) / 2 ? part.b : part.a, x, moved: true };
  else roomDrag = { fixed: room.pitches ? roomT(x) : snapInRoom(roomT(x)), x, y: roomMouseY(e), moved: false };
});

roomEl.addEventListener('pointermove', (e) => {
  const x = roomMouseX(e);
  if (!roomDrag) {
    roomEl.style.cursor = partEdgeAt(x) ? 'ew-resize' : '';
    return;
  }
  if (roomDrag.head) {
    seekInRoom(x);
    return;
  }
  if (!roomDrag.moved && Math.abs(x - roomDrag.x) < 3) return;
  roomDrag.moved = true;
  const to = roomT(within(x, [0, roomEl.clientWidth]));
  const t = room.pitches ? to : snapInRoom(to);
  const band = roomDrag.y === undefined ? bandOf(roomPart()) : draggedBand(roomDrag.y, roomMouseY(e));
  setRoomPart(Math.min(t, roomDrag.fixed), Math.max(t, roomDrag.fixed), band);
});

function endRoomDrag(e) {
  const d = roomDrag;
  roomDrag = null;
  if (!d || d.head || d.moved) return;
  // A click: lets go of the part, picks the clip there and brings the playhead.
  const spot = d.y === undefined ? null : spotAt(d.x, d.y);
  if (spot) setRoomPart(spot.a, spot.b, bandOf(spot));
  else setRoomPart(0, 0);
  pickRoomClip(roomT(d.x));
  seekInRoom(d.x);
}
roomEl.addEventListener('pointerup', endRoomDrag);
roomEl.addEventListener('pointercancel', () => {
  roomDrag = null;
});

function seekInRoom(x) {
  room.playing = null;
  activeMode().seek(Math.max(0, snapInRoom(roomT(x))));
  placeRoomHead();
}

// Selects the clip at t on the timeline too, so Adjust shows its effects.
function pickRoomClip(t) {
  const c = roomSource() ? null : roomClipAt(t);
  if (!c || tl.selected.has(c.id)) return;
  tl.selected = new Set(withLinked([c]).map((x) => x.id));
  selectionChanged();
}

roomEl.addEventListener('dblclick', (e) => {
  const c = roomClipAt(roomT(roomMouseX(e)));
  if (c && e.target !== $('snd-gain')) setRoomPart(c.start, clipEnd(c));
});

roomEl.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (roomClips().length) roomMenu(e.clientX, e.clientY);
});

roomEl.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.altKey) {
      zoomRoom(e.deltaY < 0 ? 1.25 : 0.8, roomMouseX(e));
      return;
    }
    room.from = Math.max(-0.02 / room.zoom, room.from + (e.deltaY || e.deltaX) / room.zoom);
    renderRoom();
  },
  { passive: false },
);

// ---------- The part's volume handle ----------

const gainEl = $('snd-gain');
let gainDrag = null; // { y, db, before: clip -> its effects as they were }
const gainText = (db) => `Volume ${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;

gainEl.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  if (e.button !== 0 || !room.part || trackLocked(room.track)) return;
  gainEl.setPointerCapture(e.pointerId);
  const { a, b } = room.part;
  gainDrag = { y: e.clientY, db: 0, before: new Map(partClips(room.track, a, b).map((c) => [c.id, c.effects])) };
});

gainEl.addEventListener('pointermove', (e) => {
  if (!gainDrag) return;
  const db = Math.round((gainDrag.y - e.clientY) * 2) / 10;
  if (db === gainDrag.db) return;
  if (!gainDrag.moved) commit();
  Object.assign(gainDrag, { db, moved: true });
  const { a, b } = room.part;
  for (const [id, effects] of gainDrag.before) clipById(id).effects = effects;
  changePartVolume(room.track, a, b, (fx, from, to) => louderPart(fx, from, to, db));
  gainEl.textContent = gainText(db);
  renderClips();
});

function endGainDrag() {
  if (gainDrag?.moved) lookChanged();
  gainDrag = null;
  gainEl.textContent = '↕ Volume';
}
gainEl.addEventListener('pointerup', endGainDrag);
gainEl.addEventListener('pointercancel', endGainDrag);

// ---------- Keys ----------

// While the waveform has the keyboard, these work on it instead of the timeline.
const ROOM_KEYS = {
  Space: () => playRoom(),
  Delete: () => runRoomAction(bandOf(room.part) ? 'spot-out' : 'cut'),
  Backspace: () => runRoomAction(bandOf(room.part) ? 'spot-out' : 'cut'),
  Escape: () => setRoomPart(0, 0),
  '=': () => zoomRoom(1.5),
  '-': () => zoomRoom(1 / 1.5),
  '\\': () => fitRoom(),
};

roomEl.addEventListener('keydown', (e) => {
  const combo = comboOf(e);
  const act = ROOM_KEYS[combo];
  if (!act || (['Delete', 'Backspace', 'Escape'].includes(combo) && !roomPart())) return;
  e.preventDefault();
  e.stopPropagation();
  act();
});
