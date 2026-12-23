'use strict';
// Source mode: plays one clip from the media bin, by itself, on the Rust engine. The
// engine decodes frames and sound ahead; this owns the clock (the sound card's
// when there is sound) and draws whichever frame is due.
const src = {
  m: null, // the media item
  player: null, // for exact frames
  picture: null, // while playing: { player, behind }
  sound: null, // and the sound's own player, so a picture that skips ahead leaves it alone
  fps: 30,
  duration: 0,
  playing: false,
  time: 0,
  shown: null, // the exact frame on screen, if it is one
  origin: 0,
  clockStart: 0,
  sources: [],
  nextAudio: 0,
  token: 0,
};

function srcClock() {
  if (!src.playing) return src.time;
  if (src.m.info.audio) return src.origin + Math.max(0, heardTime() - src.clockStart) * pace.speed;
  return src.origin + ((performance.now() - src.clockStart) / 1000) * pace.speed;
}

function srcLastFrame() {
  return src.duration ? Math.max(0, Math.ceil(src.duration * src.fps) - 1) : Infinity;
}

function srcPump() {
  if (!src.playing || !src.m.info.audio) return;
  if (src.nextAudio < audioCtx.currentTime) src.nextAudio = audioCtx.currentTime + 0.02;
  while (src.nextAudio - audioCtx.currentTime < AUDIO_AHEAD) {
    const s = src.sound.readAudio(AUDIO_RATE / 2);
    if (!s.length) break;
    scheduleSamples(s, s.length / 2, src.nextAudio, null, src.sources);
    src.nextAudio += s.length / 2 / AUDIO_RATE;
  }
}

function openSrcSound(t) {
  src.sound?.stop();
  src.sound = null;
  if (!src.m.info.audio) return;
  const player = makePlayer(src.m, { w: 2, h: 2 }, { video: false });
  player.start(t);
  src.sound = atPace(player);
}

// Plays from where it is, or goes on from there at another speed (below 0: backwards).
function srcPlayAt(speed) {
  if (!src.player || src.m.kind === 'image') return;
  if (src.playing && speed > 0) {
    changeSrcSpeed(speed);
    return;
  }
  if (!rewind.on) srcPause();
  stopRewind();
  setPace(speed);
  if (speed > 0) srcPlay();
  else startRewind();
  showPace();
}

// The picture plays on; the sound still to come was made for the old speed.
function changeSrcSpeed(speed) {
  const t = srcClock();
  stopSources(src.sources);
  setPace(speed);
  src.origin = t;
  if (src.sound) {
    src.clockStart = heardTime();
    src.nextAudio = audioCtx.currentTime + SOUND_RESTART;
    openSrcSound(t + (src.nextAudio - src.clockStart) * speed);
  } else src.clockStart = performance.now();
  refreshTransport();
}

async function srcPlay() {
  const token = ++src.token;
  if (src.duration && src.time >= src.duration - 1 / src.fps) src.time = 0;
  src.picture = { player: makePlayer(src.m, src.size, { audio: false }), behind: null };
  if (src.m.info.video) src.picture.player.start(src.time);
  openSrcSound(src.time);
  if (src.m.info.audio) await audioOut();
  // Start the clock once the first frame is ready.
  const t0 = performance.now();
  while (token === src.token && performance.now() - t0 < 1500 && !src.picture.player.videoReady()) await pause(4);
  if (token !== src.token) return;
  src.playing = true;
  src.origin = src.time;
  if (src.m.info.audio) {
    src.nextAudio = audioCtx.currentTime + 0.08;
    src.clockStart = src.nextAudio;
    srcPump();
  } else {
    src.clockStart = performance.now();
  }
  refreshTransport();
}

function srcPause() {
  src.token++;
  stopRewind();
  if (!src.player) return;
  if (src.playing) src.time = Math.min(srcClock(), src.duration || Infinity);
  src.playing = false;
  endPace();
  stopSources(src.sources);
  src.picture?.player.stop();
  src.sound?.stop();
  src.picture = null;
  src.sound = null;
  refreshTransport();
}

function srcSeek(t) {
  if (!src.player) return;
  if (src.playing || rewind.on) srcPause();
  playheadMovedTo(Math.max(0, Math.min(t, src.duration || t)));
  showSourceAt(t);
}

function showSourceAt(t) {
  src.time = Math.max(0, Math.min(t, src.duration || t));
  refreshTransport();
  if (src.m.info.video) {
    src.shown = null;
    showSourceStrip();
    fillStrips();
    requestExact(src.player, srcFrame(), (f) => {
      if (!f || src.playing || view.mode !== 'source') return;
      // Late: while the small pictures keep up, an older one would jump back.
      if (f.index !== srcFrame() && hasStrip(src.m, src.time)) return;
      src.shown = f.index;
      draw(f);
    });
  }
}

const srcFrame = () => Math.floor(src.time * src.fps + 1e-6);

// The small picture for where the playhead is, until the exact frame is there.
const showSourceStrip = newestWins(async () => {
  const picture = await stripPicture(src.m, src.time);
  if (picture && !src.playing && view.mode === 'source' && src.shown !== srcFrame()) {
    composite([{ canvas: putPicture('source', picture), alpha: 1 }]);
  }
});

const srcEnded = () => (!src.m.info.video || src.picture.player.ended()) && (!src.sound || src.sound.ended());

function srcTick() {
  if (rewind.on) rewindTick(showSourceAt);
  if (!src.playing) return;
  srcPump();
  const t = srcClock();
  const { picture } = src;
  const f = picture.player.frameAt(t);
  if (f) draw(f);
  if (src.m.info.video) keepUp(picture, t, pace.speed);
  src.time = t;
  if ((src.duration && t >= src.duration) || (srcEnded() && !src.sources.length)) {
    srcPause();
    src.time = Math.min(t, src.duration || t);
  }
  refreshTransport();
}

// Loads a media item into the Source viewer.
function openSource(m) {
  srcPause();
  src.m = m;
  src.player = null;
  src.size = null;
  setMode('source');
  if (m.kind === 'image') {
    $('still').src = fileUrl(m.path);
    viewerShow('image');
    src.infoText = m.name;
    src.duration = 0;
    refreshTransport();
    return;
  }
  const v = m.info.video;
  src.fps = mediaFps(m);
  src.duration = m.info.duration || 0;
  src.time = 0;
  const size = v ? previewSize(v.width, v.height, quality.still()) : { w: 2, h: 2 };
  sizeCanvas(size.w, size.h);
  src.size = size;
  src.player = makePlayer(m, size, { audio: false });
  if (v) {
    viewerShow('video');
    src.infoText = `${m.name} · ${v.width}×${v.height} · ${+src.fps.toFixed(3)} fps · ${v.codec}${isDeep(m) ? ` ${v.depth}-bit` : ''}${m.info.audio ? ` · ${m.info.audio.codec} audio` : ''}`;
    srcSeek(0);
  } else {
    viewerShow('audio-only', 'Audio only');
    src.infoText = `${m.name} · ${m.info.audio.codec} · ${m.info.audio.sampleRate} Hz ${m.info.audio.channels}`;
  }
  $('clip-info').textContent = src.infoText;
  refreshTransport();
}

// The preview's quality changed: the same clip and time, at the new size.
function resizeSource() {
  if (!src.player || !src.m.info.video) return;
  srcPause();
  const { width, height } = src.m.info.video;
  src.size = previewSize(width, height, quality.still());
  sizeCanvas(src.size.w, src.size.h);
  src.player = makePlayer(src.m, src.size, { audio: false });
  srcSeek(src.time);
}

// Empties the Source viewer.
function closeSource() {
  srcPause();
  Object.assign(src, { m: null, player: null, size: null, infoText: '', duration: 0, time: 0 });
}

// ---------- In and out points ----------

// In and out points marked on a clip in the Source viewer (I and O), used when
// it goes onto the timeline.
function sourceMarksFor(m) {
  return { in: m.markIn ?? null, out: m.markOut ?? null };
}

// The part of m that goes on the timeline: between its marks, or all of it.
function markedPart(m) {
  const marks = sourceMarksFor(m);
  const from = marks.in ?? 0;
  return { from, to: marks.out ?? (m.kind === 'image' ? from + STILL_SECONDS : mediaLength(m)) };
}

function srcMark(which) {
  if (!src.m || src.m.kind === 'image') return;
  const t = Math.round(src.time * src.fps) / src.fps;
  if (which === 'in') {
    src.m.markIn = t;
    if (src.m.markOut != null && src.m.markOut <= t) src.m.markOut = null;
  }
  if (which === 'out') {
    src.m.markOut = t;
    if (src.m.markIn != null && src.m.markIn >= t) src.m.markIn = null;
  }
  if (which === 'clear') {
    src.m.markIn = null;
    src.m.markOut = null;
  }
  refreshTransport();
}

view.modes.source = {
  markIn: () => srcMark('in'),
  markOut: () => srcMark('out'),
  clearMarks: () => srcMark('clear'),
  marks: () => (src.m ? { in: src.m.markIn ?? null, out: src.m.markOut ?? null } : { in: null, out: null }),
  play: () => srcPlayAt(1),
  playAt: srcPlayAt,
  pause: srcPause,
  toggle: () => (src.playing || rewind.on ? srcPause() : srcPlayAt(1)),
  playing: () => src.playing || rewind.on,
  seek: srcSeek,
  step: (n) => {
    if (src.player)
      srcSeek((Math.max(0, Math.min(Math.floor(src.time * src.fps + 1e-6) + n, srcLastFrame())) + 0.001) / src.fps);
  },
  time: () => src.time,
  duration: () => src.duration,
  fps: () => src.fps,
  tick: srcTick,
  enter: () => {
    if (!src.m) {
      viewerShow('', 'Click a clip in the media bin');
      $('clip-info').textContent = '';
      return;
    }
    $('clip-info').textContent = src.infoText || '';
    if (src.size) sizeCanvas(src.size.w, src.size.h);
    if (src.m.kind === 'image') viewerShow('image');
    else if (src.m.info.video) {
      viewerShow('video');
      srcSeek(src.time);
    } else viewerShow('audio-only', 'Audio only');
  },
};
