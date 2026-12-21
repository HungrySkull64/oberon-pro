'use strict';
// Timeline mode while paused: the exact frame under the playhead, moving the
// playhead, and catching up after an edit.
// Paused: decode the exact frames under the playhead and layer them.
// One render at a time; the newest request wins.
const stillPlayers = new Map(); // media path + size -> player

const exactProg = { busy: false, again: false, shown: null };

async function showProgramExact() {
  if (view.mode !== 'timeline' || prog.playing) return;
  if (exactProg.busy) {
    exactProg.again = true;
    return;
  }
  exactProg.busy = true;
  do {
    exactProg.again = false;
    const t = tl.playhead;
    const layers = layersAt(t);
    const frames = await Promise.all(
      layers.map(async (l) => {
        const c = l.clip;
        const key = `${c.m.path}|${prog.size.w}x${prog.size.h}`;
        if (!stillPlayers.has(key)) stillPlayers.set(key, makePlayer(c.m, prog.size, { audio: false }));
        try {
          return await stillPlayers.get(key).exactFrame(Math.floor(srcTime(c, t) * mediaFps(c.m) + 1e-6));
        } catch (e) {
          setStatus(`Could not decode frame: ${e.message}`);
          return null;
        }
      }),
    );
    if (!exactProg.again && !prog.playing && view.mode === 'timeline') {
      const shown = layers.map((l, i) => ({ ...l, canvas: frames[i] ? putFrame(`still${i}`, frames[i]) : null }));
      exactProg.shown = { t, canvases: new Map(shown.map((l) => [l.clip.id, l.canvas])) };
      composite(shown);
    }
  } while (exactProg.again);
  exactProg.busy = false;
}

// Redraws the frame on screen after a change to how clips look, without
// decoding again, so controls can be dragged smoothly.
function redrawProgram() {
  if (prog.playing || view.mode !== 'timeline') return;
  const s = exactProg.shown;
  const layers = layersAt(tl.playhead);
  if (!s || s.t !== tl.playhead || layers.some((l) => !s.canvases.has(l.clip.id))) {
    showProgramExact();
    return;
  }
  composite(layers.map((l) => ({ ...l, canvas: s.canvases.get(l.clip.id) })));
}

function programSeek(t) {
  if (prog.playing) progPause();
  tl.playhead = Math.max(0, t);
  renderPlayhead();
  refreshTransport();
  showProgramExact();
}

// After an edit: what's on screen may have changed.
function programEdited() {
  if (prog.playing) {
    progPause();
    return;
  }
  if (view.mode === 'timeline') {
    viewerShow(tl.clips.length ? 'video' : '', 'Drag clips onto the timeline');
    showProgramExact();
  }
  refreshTransport();
}

function programResize() {
  prog.size = progSize();
  stillPlayers.clear();
  if (view.mode === 'timeline') {
    sizeCanvas(prog.size.w, prog.size.h);
    programEdited();
  }
}

view.modes.timeline = {
  play: progPlay,
  pause: progPause,
  toggle: () => (prog.playing ? progPause() : progPlay()),
  playing: () => prog.playing,
  seek: (t) => programSeek(snapFrame(t)),
  step: (n) => programSeek(snapFrame(tl.playhead + n * frameDur())),
  time: () => tl.playhead,
  duration: tlDuration,
  fps: () => project.fps,
  tick: progTick,
  markIn: () => {
    tl.markIn = snapFrame(tl.playhead);
    if (tl.markOut !== null && tl.markOut <= tl.markIn) tl.markOut = null;
    renderRuler();
  },
  markOut: () => {
    tl.markOut = snapFrame(tl.playhead);
    if (tl.markIn !== null && tl.markIn >= tl.markOut) tl.markIn = null;
    renderRuler();
  },
  clearMarks: () => {
    tl.markIn = null;
    tl.markOut = null;
    renderRuler();
  },
  enter: () => {
    sizeCanvas(prog.size.w, prog.size.h);
    $('clip-info').textContent = `${project.w}×${project.h} · ${project.fps} fps`;
    programEdited();
  },
};

prog.size = progSize();
