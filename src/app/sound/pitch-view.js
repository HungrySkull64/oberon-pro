'use strict';
// The pitch view of the Sound panel: the same sound, drawn by its pitches (pitch-tiles.js),
// where a box around a noise can be mended, turned down or taken out (fx/sound-spots.js).

const pitchTiles = {
  made: new Map(), // key -> canvas, the one used last at the end
  wanted: new Map(), // key -> { m, step, n }, since the last drawing
  reader: null,
  busy: false,
};

// A sequence can change, so its pictures only count for the edit they were made in.
const pitchKey = (m, step, n) => [isSequence(m) ? `${m.id} ${stage.now.id}` : m.path, step, n].join(' ');

function pitchTile(m, step, n) {
  const key = pitchKey(m, step, n);
  const tile = pitchTiles.made.get(key);
  if (!tile) {
    pitchTiles.wanted.set(key, { m, step, n });
    return null;
  }
  pitchTiles.made.delete(key);
  pitchTiles.made.set(key, tile);
  return tile;
}

// Makes the tiles in sight that are missing, one after the other.
async function makePitchTiles() {
  if (pitchTiles.busy) return;
  pitchTiles.busy = true;
  try {
    while (pitchTiles.wanted.size && room.pitches) {
      const [[key, { m, step, n }]] = pitchTiles.wanted;
      const tile = await paintPitchTile(m, step, n, () => pitchTiles.wanted.has(key) && room.pitches);
      pitchTiles.wanted.delete(key);
      if (!tile) continue;
      pitchTiles.made.set(key, tile);
      if (pitchTiles.made.size > TILES_KEPT) pitchTiles.made.delete(pitchTiles.made.keys().next().value);
      renderRoom();
    }
  } finally {
    pitchTiles.reader?.stop();
    pitchTiles.reader = null;
    pitchTiles.busy = false;
  }
}

// One tile, or null if it is not wanted any more.
async function paintPitchTile(m, step, n, wanted) {
  if (pitchTiles.reader?.m !== m) {
    pitchTiles.reader?.stop();
    pitchTiles.reader = soundReader(m);
  }
  const cv = make('canvas');
  Object.assign(cv, { width: PITCH_COLUMNS, height: PITCH_ROWS });
  const g = cv.getContext('2d');
  const picture = g.createImageData(PITCH_COLUMNS, PITCH_ROWS);
  let since = performance.now();
  for (let x = 0; x < PITCH_COLUMNS; x++) {
    const power = await columnPower(pitchTiles.reader, (n * PITCH_COLUMNS + x) * step, step);
    brightRows(power).forEach((v, y) => {
      picture.data.set([...PITCH_COLORS[v], 255], 4 * (y * PITCH_COLUMNS + x));
    });
    if (performance.now() - since < READ_SLICE) continue;
    await pause(0);
    since = performance.now();
    if (!wanted()) return null;
  }
  g.putImageData(picture, 0, 0);
  return cv;
}

// ---------- Drawing ----------

const pitchY = (hz, h) => h - (h - ROOM_RULER) * within(heightOfPitch(hz), [0, 1]);
const pitchAtY = (y, h) => pitchAtHeight((h - y) / (h - ROOM_RULER));
const PITCH_MARKS = [100, 200, 500, 1000, 2000, 5000, 10000];
const pitchText = (hz) => (hz < 1000 ? `${Math.round(hz)}` : `${Math.round(hz / 100) / 10}k`);
const bandText = ({ low, high }) => `${pitchText(low)} to ${pitchText(high)} Hz`;

function drawPitches(g, c, parts, h) {
  const from = Math.max(0, Math.floor(roomX(visibleFrom(c))));
  const to = Math.min(roomEl.clientWidth, roomX(visibleTo(c)));
  const step = stepForZoom(room.zoom);
  g.imageSmoothingEnabled = true;
  if (!c.m.missing) {
    for (let x = from; x < to; x++) {
      const column = Math.floor((soundTime(c, roomT(x), parts) * AUDIO_RATE) / step);
      if (column < 0) continue;
      const tile = pitchTile(c.m, step, Math.floor(column / PITCH_COLUMNS));
      if (tile) g.drawImage(tile, column % PITCH_COLUMNS, 0, 1, PITCH_ROWS, x, ROOM_RULER, 1, h - ROOM_RULER);
    }
  }
  for (const spot of spotsOnTimeline(c)) drawSpot(g, spot, h);
}

// A repaired spot: darker, with a thin frame.
function drawSpot(g, { a, b, low, high }, h) {
  const [x, y] = [roomX(a), pitchY(high, h)];
  const [w, tall] = [roomX(b) - x, pitchY(low, h) - y];
  g.fillStyle = 'rgba(11, 11, 18, .72)';
  g.fillRect(x, y, w, tall);
  g.strokeStyle = '#8b7cff';
  g.lineWidth = 1;
  g.strokeRect(x + 0.5, y + 0.5, Math.max(1, w - 1), Math.max(1, tall - 1));
}

// The pitches along the left edge, over everything. Called last, so it starts the painter.
function drawPitchMarks(g, w, h) {
  g.font = '10px system-ui, sans-serif';
  for (const hz of PITCH_MARKS) {
    const y = Math.round(pitchY(hz, h));
    g.fillStyle = 'rgba(232, 232, 242, .1)';
    g.fillRect(0, y, w, 1);
    g.fillStyle = 'rgba(11, 11, 18, .7)';
    g.fillRect(0, y - 6, 26, 12);
    g.fillStyle = '#e8e8f2';
    g.fillText(pitchText(hz), 4, y + 4);
  }
  makePitchTiles();
}

function showPitches(on) {
  room.pitches = on;
  if (room.part) room.part = { a: room.part.a, b: room.part.b };
  renderRoom();
}

// ---------- Boxes ----------

const BAND_LEAST = 5; // px up or down before a drag means certain pitches

// The pitches of a part, if it has any of its own.
const bandOf = (part) => (part && part.low !== undefined ? { low: part.low, high: part.high } : undefined);
function draggedBand(y0, y1) {
  if (!room.pitches || roomSource() || Math.abs(y1 - y0) < BAND_LEAST) return undefined;
  const h = roomEl.clientHeight;
  return { low: pitchAtY(Math.max(y0, y1), h), high: pitchAtY(Math.max(ROOM_RULER, Math.min(y0, y1)), h) };
}

const spotsOnTimeline = (c) =>
  spotsOf(c.effects).map(([a, b, low, high, less]) => ({
    a: timeOfMedia(c, a),
    b: timeOfMedia(c, b),
    low,
    high,
    less,
  }));

// The repaired spot at a place in the view.
function spotAt(x, y) {
  if (!room.pitches) return null;
  const [t, hz] = [roomT(x), pitchAtY(y, roomEl.clientHeight)];
  const c = roomClipAt(t);
  const here = (s) => t >= s.a && t <= s.b && hz >= s.low && hz <= s.high;
  return (c && spotsOnTimeline(c).findLast(here)) || null;
}

// A part as a spot of clip c: [from, to, low, high] in its media.
function spotIn(c, { a, b, low = PITCH_RANGE[0] / 2, high = FX_RATE / 2 }) {
  return [mediaTime(c, Math.max(a, c.start)), mediaTime(c, Math.min(b, clipEnd(c))), low, high];
}
const partSpots = (part, change) => {
  for (const c of partClips(room.track, part.a, part.b)) if (takesEffects(c, 'audio')) change(c, spotIn(c, part));
};

// howMuch(less): how many dB quieter, given what the same box has now; null to mend it.
function repairRoomSpot(part, howMuch) {
  partSpots(part, (c, box) => {
    const now = spotsOf(c.effects).find((x) => sameSpot(x, box));
    c.effects = withSpot(c.effects, [...box, howMuch(now?.[4])]);
  });
}
const putBackSpots = (part) =>
  partSpots(part, (c, box) => {
    c.effects = withoutSpots(c.effects, box);
  });

function spotsInPart() {
  const found = [];
  if (room.part) partSpots(room.part, (c, box) => found.push(...spotsOf(c.effects).filter((x) => touchesSpot(x, box))));
  return found;
}

// What Adjust shows for Spot Repair above its controls.
function spotsFace(c, e) {
  const n = readSpots(e.params.spots).length;
  const face = make('div', 'fx-spots');
  const what = n ? `${n} ${n === 1 ? 'spot' : 'spots'} repaired` : 'Draw a box around a noise in the pitch view';
  const open = make('button', 'btn', 'Open the pitch view');
  open.addEventListener('click', () => {
    room.pitches = true;
    openSoundPanel(c.strip ? null : clipById(c.id));
  });
  face.append(make('span', '', what), open);
  return [face];
}
