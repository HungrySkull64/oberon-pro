'use strict';
// The waveforms on the timeline's clips, as sharp as the screen: only what is near the part in
// sight is drawn, in the screen's own pixels. One that hasn't changed is used again: drawing
// them takes far longer than the rest of the timeline. The sums are in wave-shape.js.
const WAVE_PER_SECOND = 100;
const WAVE_COLORS = {
  audio: { reach: 'rgba(62, 230, 200, .5)', body: '#3ee6c8', line: 'rgba(11, 11, 18, .75)' },
  video: { reach: 'rgba(232, 232, 242, .25)', body: 'rgba(232, 232, 242, .3)' },
};
const NAME_STRIP = 14; // px along the top of a sound that has room for its name there
const NAME_FROM = 54; // px a clip needs to have room for that
const SIDES_FROM = 20; // px a waveform needs to show left and right apart

let waves = new Map(); // clip id -> { says, peaks, sound, canvas }, of the clips drawn last
let wavesUsed = new Map(); // those drawn now

// ---------- Reading ----------

const wavesWanted = new Set(); // the media whose sound is still to be read closely
let readingWaves = false;

// Reads the sound of clips closely the first time they are in sight, one file after another.
function wantWave(m) {
  if (m.sound !== undefined || m.missing || !m.info?.audio || isSequence(m) || ob.background.isHelper) return;
  wavesWanted.add(m);
  readWaves();
}

async function readWaves() {
  if (readingWaves) return;
  readingWaves = true;
  for (const m of wavesWanted) {
    while (speedCheck.job) await pause(300);
    wavesWanted.delete(m);
    const perSecond = slicesFor(mediaLength(m));
    const { path } = m;
    m.sound = null; // asked for: once is enough, also when it can't be read
    try {
      const read = await ob.soundSides(path, !isMono(m), perSecond);
      if (m.path === path) m.sound = wholeWave(read, isMono(m), perSecond);
      showWaves();
    } catch {
      /* what there is of it stays */
    }
  }
  readingWaves = false;
}

// ---------- Drawing ----------

// How the height of a clip's sound is shared out.
function waveRoom(c) {
  const h = trackById(c.track).h - 13; // without the lane's and the clip's edges
  const audio = trackKind(c.track) === 'audio';
  const top = audio && h >= NAME_FROM ? NAME_STRIP : 0;
  const sides = audio && c.m.sound?.sides === 2 && h - top >= SIDES_FROM ? 2 : 1;
  return { h, top, sides, audio };
}

// The part of a clip that is drawn, in the screen's own pixels from the timeline's start.
function waveReach(c, [from, to], sharp) {
  const { left, width } = clipSpan(c);
  const x0 = Math.floor(Math.max(left, from) * sharp);
  return { x0, x1: Math.max(x0 + 1, Math.ceil(Math.min(left + width, to) * sharp)) };
}

// The canvas with the waveform of clip c, for the stretch of the timeline that is drawn.
function waveCanvas(c, stretch) {
  wantWave(c.m);
  const sharp = window.devicePixelRatio || 1;
  const room = waveRoom(c);
  const reach = waveReach(c, stretch, sharp);
  const { left } = clipSpan(c);
  // All that it depends on, besides the sound. Not where the clip is: it may move along.
  const place = [reach.x0 - Math.round(left * sharp), reach.x1 - reach.x0, sharp, tl.zoom];
  const says = JSON.stringify([place, room, c.in, c.out, c.speed, c.ramp, c.back, findEffect(c, 'volume')]);
  const last = waves.get(c.id);
  const same = last && last.says === says && last.peaks === c.m.peaks && last.sound === c.m.sound;
  const wave = same ? last : { says, peaks: c.m.peaks, sound: c.m.sound, canvas: drawWave(c, room, reach, sharp) };
  wave.canvas.style.left = `${reach.x0 / sharp - left - 1}px`; // 1: the clip's edge
  wavesUsed.set(c.id, wave);
  return wave.canvas;
}

// Call it once all clips are drawn: only their waveforms are kept.
function forgetWaves() {
  waves = wavesUsed;
  wavesUsed = new Map();
}

// The moments in the media where the columns start, and where the last one ends.
function columnTimes(c, { x0, x1 }, sharp) {
  const end = clipEnd(c);
  return Float64Array.from({ length: x1 - x0 + 1 }, (_, i) =>
    mediaTime(c, Math.max(c.start, Math.min(end, (x0 + i) / sharp / tl.zoom))),
  );
}

// How much louder or softer the clip plays at each of these moments.
function columnGains(c, times) {
  const e = findEffect(c, 'volume');
  if (e && isKeyed(e, 'level')) return times.map((t) => clipGain(c, t));
  return new Float64Array(times.length).fill(clipGain(c, c.in));
}

function drawWave(c, room, reach, sharp) {
  const cv = make('canvas', 'wave');
  cv.width = reach.x1 - reach.x0;
  cv.height = Math.round(room.h * sharp);
  cv.style.width = `${cv.width / sharp}px`;
  cv.style.height = `${cv.height / sharp}px`;
  const g = cv.getContext('2d');
  const wave = c.m.sound || roughWave(c.m.peaks, WAVE_PER_SECOND);
  const times = columnTimes(c, reach, sharp);
  const gains = columnGains(c, times);
  const all = Array.from({ length: wave.sides }, (_, side) => waveColumns(wave, side, times));
  const colors = WAVE_COLORS[room.audio ? 'audio' : 'video'];
  // From nearby the wave itself can be seen, and how loud it is on the whole says less.
  const near = (tl.zoom * sharp) / speedOf(c);
  const body = Math.max(0, Math.min(1, (500 - near) / 300));
  if (!room.audio) {
    drawFromBelow(g, togetherColumns(all), gains, colors);
    return cv;
  }
  const top = Math.round(room.top * sharp);
  const tall = (cv.height - top) / room.sides;
  const shown = room.sides === 2 ? all : [togetherColumns(all)];
  shown.forEach((columns, i) => {
    const lane = { mid: top + tall * (i + 0.5), reach: tall / 2 - sharp };
    drawSide(g, columns, gains, lane, { ...colors, bodyAlpha: body, thin: Math.max(1, Math.round(sharp)) });
  });
  if (room.sides === 2) {
    g.fillStyle = colors.line;
    g.fillRect(0, Math.round(top + tall - sharp / 2), cv.width, Math.max(1, Math.round(sharp)));
  }
  return cv;
}

// How high a sound of this strength is drawn. Quiet sounds get more than their share: speech
// would otherwise be hardly more than a line.
const waveHeight = (v) => Math.sign(v) * Math.min(1, Math.abs(v)) ** 0.65;

// One side around its middle: how far it goes, with how loud it is on the whole inside.
function drawSide(g, columns, gains, { mid, reach }, { reach: outer, body, bodyAlpha, thin }) {
  const y = (v) => mid - waveHeight(v) * reach;
  g.fillStyle = bodyAlpha > 0 ? outer : body;
  for (let x = 0; x * 3 < columns.length; x++) {
    const top = y(Math.max(0, columns[x * 3 + 1] * gains[x]));
    const tall = y(Math.min(0, columns[x * 3] * gains[x])) - top;
    if (tall >= thin) g.fillRect(x, top, 1, tall);
    else g.fillRect(x, top + tall / 2 - thin / 2, 1, thin); // silence is a thin line
  }
  if (!bodyAlpha) return;
  g.globalAlpha = bodyAlpha;
  g.fillStyle = body;
  for (let x = 0; x * 3 < columns.length; x++) {
    const half = waveHeight(columns[x * 3 + 2] * gains[x]) * reach;
    if (half > 0) g.fillRect(x, mid - half, 1, 2 * half);
  }
  g.globalAlpha = 1;
}

// The sound of a video clip, small along its bottom.
function drawFromBelow(g, columns, gains, colors) {
  const { height } = g.canvas;
  g.fillStyle = colors.reach;
  for (let x = 0; x * 3 < columns.length; x++) {
    const loud = Math.max(columns[x * 3 + 1], -columns[x * 3]) * gains[x];
    const tall = Math.max(1, (Math.min(1, loud) * height) / 2.4);
    g.fillRect(x, height - tall, 1, tall);
  }
}

// Which side is which, beside the waveforms. They stay in sight, as the clip's name does.
function sideMarks(c) {
  const { h, top, sides } = waveRoom(c);
  if (sides < 2) return [];
  const box = make('span', 'sides');
  for (const [i, side] of ['L', 'R'].entries()) {
    const mark = make('span', '', side);
    mark.title = i ? 'Right' : 'Left';
    mark.style.top = `${top + ((h - top) * (i + 0.5)) / 2}px`;
    box.append(mark);
  }
  return [box];
}
