'use strict';
// Draws the Sound panel: the waveform with its volume line, beats and blends, the
// part picked out, and the playhead.
const roomCanvas = $('snd-canvas');
const ROOM_RULER = 22; // px of times along the top
const FINE_PER_SECOND = 1000; // a closer look at the sound than the timeline's
const ROOM_COLORS = {
  wave: 'rgba(62, 230, 200, .75)',
  line: '#8b7cff',
  blend: 'rgba(139, 124, 255, .13)',
  beat: 'rgba(138, 138, 166, .16)',
  bar: 'rgba(138, 138, 166, .42)',
  edge: '#24243a',
  text: '#8a8aa6',
};

function renderRoom() {
  if (!roomOpen()) return;
  followSelection();
  const clips = roomClips();
  const source = roomSource();
  $('snd-empty').hidden = clips.length > 0;
  // A different sound: start by showing all of it.
  const showing = source ? source.path : room.track;
  if (clips.length && showing !== room.shown) {
    room.shown = showing;
    fitRoom(true);
    return;
  }
  for (const m of new Set(clips.map((c) => c.m))) {
    findTempo(m);
    readFinePeaks(m);
  }
  drawRoom(clips);
  placeRoomPart();
  placeRoomHead();
  refreshRoomButtons();
}

// The closer waveform is read once, the first time it's wanted.
function readFinePeaks(m) {
  if (m.finePeaks !== undefined || m.missing || isSequence(m)) return;
  m.finePeaks = null;
  ob.peaks(m.path, FINE_PER_SECOND).then(
    (p) => {
      m.finePeaks = p;
      renderRoom();
    },
    () => {},
  );
}

function drawRoom(clips) {
  const [w, h] = [roomEl.clientWidth, roomEl.clientHeight];
  const sharp = window.devicePixelRatio || 1;
  roomCanvas.width = w * sharp;
  roomCanvas.height = h * sharp;
  const g = roomCanvas.getContext('2d');
  g.scale(sharp, sharp);
  g.font = '11px system-ui, sans-serif';
  drawRoomTimes(g, w);
  for (const c of clips) {
    const [x0, x1] = [roomX(visibleFrom(c)), roomX(visibleTo(c))];
    if (x1 < 0 || x0 > w) continue;
    const parts = bentParts(c);
    if (room.pitches) drawPitches(g, c, parts, h);
    else drawBeats(g, c, parts, h);
    drawBlends(g, c, parts, h);
    if (!room.pitches) {
      drawRoomWave(g, c, parts, h);
      drawVolumeLine(g, c, h);
    }
    g.fillStyle = ROOM_COLORS.edge;
    g.fillRect(Math.round(roomX(c.start)), ROOM_RULER, 1, h);
    g.fillRect(Math.round(roomX(clipEnd(c))), ROOM_RULER, 1, h);
    drawClipName(g, c, h);
  }
  if (room.pitches) drawPitchMarks(g, w, h);
}

function drawClipName(g, c, h) {
  const [x0, x1] = [Math.max(0, roomX(c.start)), roomX(clipEnd(c))];
  if (x1 - x0 < 40) return;
  g.save();
  g.beginPath();
  g.rect(x0, ROOM_RULER, x1 - x0 - 4, h);
  g.clip();
  g.fillStyle = ROOM_COLORS.text;
  g.fillText(c.m.name, x0 + 6, h - 7);
  g.restore();
}

function drawRoomTimes(g, w) {
  const step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800].find(
    (s) => s * room.zoom >= 80,
  );
  g.fillStyle = ROOM_COLORS.text;
  const every = step || 3600;
  for (let n = Math.max(0, Math.floor(room.from / every)); roomX(n * every) < w; n++) {
    const x = Math.round(roomX(n * every));
    g.fillRect(x, ROOM_RULER - 6, 1, 6);
    g.fillText(clockText(n * every, every < 1 ? (every < 0.1 ? 2 : 1) : 0), x + 4, 14);
  }
}

// 83.5 as 1:23.5
function clockText(t, places = 1) {
  const s = (t % 60).toFixed(places);
  return `${Math.floor(t / 60)}:${s.padStart(places ? places + 3 : 2, '0')}`;
}

// The loudest point of the media between two times.
function peakBetween(m, t0, t1) {
  const fine = m.finePeaks && t1 - t0 < 0.02;
  const peaks = fine ? m.finePeaks : m.peaks;
  if (!peaks) return 0;
  const per = fine ? FINE_PER_SECOND : WAVE_PER_SECOND;
  let v = 0;
  const last = Math.min(peaks.length - 1, Math.floor(t1 * per));
  for (let i = Math.max(0, Math.floor(t0 * per)); i <= last; i++) if (peaks[i] > v) v = peaks[i];
  return v;
}

function drawRoomWave(g, c, parts, h) {
  const mid = ROOM_RULER + (h - ROOM_RULER) / 2;
  const tall = (h - ROOM_RULER) / 2 - 20;
  const from = Math.max(0, Math.floor(roomX(visibleFrom(c))));
  const to = Math.min(roomEl.clientWidth, roomX(visibleTo(c)));
  g.fillStyle = c.disabled ? ROOM_COLORS.bar : ROOM_COLORS.wave;
  for (let x = from; x < to; x++) {
    const [t0, t1] = [roomT(x), roomT(x + 1)];
    const [s0, s1] = rising(soundTime(c, t0, parts), soundTime(c, t1, parts));
    const loud = peakBetween(c.m, s0, s1) * clipGain(c, s0) * transitionMix(c, t0);
    const y = Math.min(1, loud) * tall;
    g.fillRect(x, mid - y, 1, Math.max(1, 2 * y));
  }
}

// 0 dB sits a little under the top, silence at the bottom.
const volumeY = (db, h) => {
  const top = ROOM_RULER + 12;
  return top + (1 - (Math.max(SILENT, db) - SILENT) / (15 - SILENT)) * (h - top - 22);
};

function drawVolumeLine(g, c, h) {
  if (!findEffect(c, 'volume')) return;
  const [from, to] = [Math.max(0, roomX(c.start)), Math.min(roomEl.clientWidth, roomX(clipEnd(c)))];
  g.strokeStyle = ROOM_COLORS.line;
  g.lineWidth = 1.5;
  g.beginPath();
  for (let x = from; x <= to; x++) g.lineTo(x, volumeY(volumeAt(c.effects, mediaTime(c, roomT(x))), h));
  g.stroke();
}

// A line on every beat, stronger where a bar starts, as far apart as fits.
function drawBeats(g, c, parts, h) {
  const beat = steadyBeat(c.m);
  if (!beat || c.back) return;
  const len = 60 / beat.bpm;
  const every = [1, 4, 16].find((n) => n * len * room.zoom >= 9);
  if (!every) return;
  const [from, to] = [Math.max(visibleFrom(c), room.from), Math.min(visibleTo(c), roomT(roomEl.clientWidth))];
  const first = Math.ceil((soundTime(c, from, parts) - beat.first) / len / every) * every;
  for (let n = first; ; n += every) {
    const t = timeOfSound(c, beat.first + n * len, parts);
    if (t > to || n - first > 4000) break;
    g.fillStyle = n % (every === 1 ? 4 : 16) === 0 ? ROOM_COLORS.bar : ROOM_COLORS.beat;
    g.fillRect(Math.round(roomX(t)), ROOM_RULER, 1, h);
  }
}

// When media second s of a clip is heard. Inside a blend it is searched for.
function timeOfSound(c, s, parts) {
  const p = parts.find((x) => s >= x.at(x.from) && s <= x.at(x.to));
  if (!p) return timeOfMedia(c, s);
  let [a, b] = [p.from, p.to];
  for (let i = 0; i < 30; i++) {
    const t = (a + b) / 2;
    if (p.at(t) < s) a = t;
    else b = t;
  }
  return a;
}

function drawBlends(g, c, parts, h) {
  for (const p of parts) {
    if (p.at !== p.b) continue; // drawn once, with the song arriving
    g.fillStyle = ROOM_COLORS.blend;
    g.fillRect(roomX(p.from), ROOM_RULER, (p.to - p.from) * room.zoom, h);
    g.fillStyle = ROOM_COLORS.line;
    const name = transitionName({ clip: c, side: 'tin' });
    if ((p.to - p.from) * room.zoom > 90) g.fillText(name, roomX(p.from) + 6, ROOM_RULER + 14);
  }
}

// ---------- What lies over the waveform ----------

function placeRoomPart() {
  const part = roomPart();
  const el = $('snd-part');
  el.hidden = !part;
  if (!part) return;
  const [x0, x1] = [Math.max(-4, roomX(part.a)), Math.min(roomEl.clientWidth + 4, roomX(part.b))];
  el.hidden = x1 < 0 || x0 > roomEl.clientWidth;
  el.style.left = `${x0}px`;
  el.style.width = `${Math.max(1, x1 - x0)}px`;
  const boxed = part.low !== undefined;
  el.classList.toggle('boxed', boxed);
  el.style.top = boxed ? `${pitchY(part.high, roomEl.clientHeight)}px` : '';
  el.style.height = boxed ? `${pitchY(part.low, roomEl.clientHeight) - pitchY(part.high, roomEl.clientHeight)}px` : '';
  $('snd-gain').hidden = !!roomSource() || room.pitches;
}

function placeRoomHead() {
  const x = roomX(activeMode().time());
  const el = $('snd-head');
  el.hidden = x < 0 || x > roomEl.clientWidth;
  el.style.left = `${x}px`;
}
