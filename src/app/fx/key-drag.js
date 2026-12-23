'use strict';
// The mouse in a keyframe lane (key-lane.js). Pressing or dragging in the lane moves the
// playhead along the clip, as on the timeline's ruler. Dragging a diamond changes when
// and how much, and the playhead goes with it, so the preview always shows that moment.

const FINER = 0.1; // how much of the mouse's way counts with Alt held

// Moves the playhead for a drag in the panel: the timeline and the preview follow.
function dragPlayheadTo(t) {
  if (view.mode !== 'timeline') setMode('timeline');
  if (progOn() || t !== tl.playhead) {
    programSeek(t);
    followPlayhead();
  }
  scrubSoundAt(tl.playhead);
}

// Follows the mouse from a press on `el` until it is let go. held.x and held.y are how
// far it has gone, slower with Alt.
function followMouse(el, { press, move, drop }) {
  let held = null;
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    document.activeElement?.blur(); // the keys are for the edit again
    el.setPointerCapture(ev.pointerId);
    held = { x: 0, y: 0, last: ev };
    press(ev);
  });
  el.addEventListener('pointermove', (ev) => {
    if (!held) return;
    const part = ev.altKey ? FINER : 1;
    held.x += (ev.clientX - held.last.clientX) * part;
    held.y += (ev.clientY - held.last.clientY) * part;
    held.last = ev;
    move(held, ev);
  });
  const end = () => {
    if (!held) return;
    held = null;
    endScrubSound();
    drop();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
}

function laneMouse(c, id, params, lane) {
  const [p] = params;
  let from = 0;
  const go = (x, catching) => {
    const times = catching ? keysOf(effectOf(c, id), p.key).map((k) => k.t) : [];
    const { left, width } = lane.getBoundingClientRect();
    dragPlayheadTo(timeInLane(c, (x - left) / width, times, CATCH_PX / width));
  };
  lane.title =
    'Click or drag to move the playhead (Shift: catch on keyframes, Alt: finer) · double-click to add a keyframe';
  followMouse(lane, {
    press: (ev) => {
      from = ev.clientX;
      go(from, true);
    },
    move: ({ x }, ev) => go(from + x, ev.shiftKey),
    drop: () => {},
  });
  // The first click has put the playhead there.
  lane.addEventListener('dblclick', (ev) => {
    if (ev.target.classList.contains('fx-dot-key') || keyAt(effectOf(c, id), p.key, adjustTime(c))) return;
    toggleKeys(c, id, params);
  });
}

function keyDot(c, id, params, i, lane) {
  const [p] = params;
  const dot = make('div', 'fx-dot-key');
  dot.title =
    'Drag to change when and how much (Shift: one at a time, Alt: finer) · right-click to choose how it moves on';
  dot.addEventListener('contextmenu', (ev) => easeMenu(ev, c, id, params, i));
  let from = null;
  followMouse(dot, {
    press: () => {
      const keys = keysOf(effectOf(c, id), p.key);
      const range = p.type === 'number' && params.length === 1 ? laneRange(p, keys) : null;
      from = { key: keys[i], effects: c.effects, range, moved: false };
      dragPlayheadTo(timeOfKey(c, keys[i].t));
    },
    move: (held, ev) => {
      if (!from.moved && Math.hypot(held.x, held.y) < 3) return;
      if (!from.moved) commit();
      from.moved = true;
      const { width, height } = lane.getBoundingClientRect();
      const next = draggedKey(c, p, { id, ...from, ...held, width, height, shift: ev.shiftKey });
      c.effects = withKeysAt(from.effects, id, params, from.key.t, (k) => ({ ...k, ...next }));
      dragPlayheadTo(timeOfKey(c, next.t ?? from.key.t));
      changeLive(c, id, {});
      renderClips();
    },
    drop: () => {
      if (from.moved) lookChanged();
    },
  });
  return dot;
}
