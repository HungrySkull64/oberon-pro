'use strict';
// The small pictures in the Effects panel: each effect at work on a sample scene. While
// the mouse is over one it moves, to show what the effect is for (tile-moves.js).

const THUMB = { w: 192, h: 108 };

const sized = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

// Two small scenes to show effects on: a sunset over the sea, and a night one.
function sampleScene(night) {
  const { w, h } = THUMB;
  const cv = sized(w, h);
  const g = cv.getContext('2d');
  const fill = (stops, y0, y1) => {
    const s = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach((c, i) => s.addColorStop(i / (stops.length - 1), c));
    g.fillStyle = s;
  };
  fill(night ? ['#071226', '#14406b', '#2c9c9c'] : ['#3b3f86', '#d9737a', '#ffd08a'], 0, h * 0.62);
  g.fillRect(0, 0, w, h);
  g.fillStyle = night ? '#eef6ff' : '#fff3cf';
  g.beginPath();
  g.arc(w * (night ? 0.3 : 0.64), h * (night ? 0.26 : 0.42), h * (night ? 0.09 : 0.14), 0, 7);
  g.fill();
  const hills = (color, base, height, f) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 2)
      g.lineTo(x, h * base - Math.abs(Math.sin(x * f) + 0.5 * Math.sin(x * f * 2.3 + 1)) * h * height);
    g.lineTo(w, h);
    g.fill();
  };
  hills(night ? '#123a55' : '#8a4a78', 0.64, 0.15, 0.021);
  fill(night ? ['#1d6f7d', '#08182c'] : ['#e59a86', '#27356f'], h * 0.62, h);
  g.fillRect(0, h * 0.62, w, h * 0.38);
  g.strokeStyle = 'rgba(255, 255, 255, .35)';
  for (let i = 0; i < 7; i++) {
    const y = h * (0.67 + i * 0.05);
    g.beginPath();
    for (let x = 0; x <= w; x += 4) g.lineTo(x, y + Math.sin(x * 0.09 + i * 2) * (1 + i * 0.4));
    g.stroke();
  }
  g.fillStyle = night ? '#e8c15a' : '#f4f4fa'; // a little boat
  g.beginPath();
  g.moveTo(w * 0.27, h * 0.44);
  g.lineTo(w * 0.27, h * 0.7);
  g.lineTo(w * 0.4, h * 0.7);
  g.fill();
  g.fillStyle = night ? '#04101c' : '#2a1d3a';
  g.fillRect(w * 0.23, h * 0.71, w * 0.19, h * 0.05);
  cv.hasFrame = true;
  return cv;
}
let scenes = null;

// Draws an item's thumbnail; `t` moves it along (seconds since the mouse came over),
// null is the still one.
function drawThumb(cv, item, t) {
  scenes ||= [sampleScene(false), sampleScene(true)];
  const g = cv.getContext('2d');
  const { w, h } = THUMB;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  if (item.kind === 'audio') {
    drawSoundThumb(g, item.type, t);
    return;
  }
  if (item.sound) {
    drawBlendThumb(g, item.type, t);
    return;
  }
  if (item.kind === 'transition') {
    drawTransitionThumb(g, item.type, t);
    return;
  }
  drawEffectThumb(g, item.type, t);
}

// How far along the still picture of a transition is, where halfway shows neither clip.
const STILL_AT = { black: 0.3, white: 0.3, tint: 0.3, flash: 0.57, filmburn: 0.3, flip: 0.36 };

// One scene giving way to the other. While it moves, each round shows the next of the
// transition's ready-made settings, and the next direction if it has them.
function drawTransitionThumb(g, type, t) {
  const p = t === null ? (STILL_AT[type] ?? 0.5) : Math.min(1, (t % 1.8) / 1.2);
  const round = Math.floor((t || 0) / 1.8);
  const looks = looksOf(TRANSITION_LOOK + type).filter((l) => !l.own);
  const set = looks[round % looks.length].values;
  const [dir] = DIRECTIONS[TRANSITION_BY_TYPE.get(type).dirs ? round % DIRECTIONS.length : 0];
  const layers = [false, true].map((arriving) => {
    const transitions = [{ type, dir, set, p, alone: false, arriving }];
    return { canvas: scenes[+arriving], alpha: dissolveAlpha(transitions), t: 0, transitions };
  });
  stackLayers(layers, g, THUMB.w, THUMB.h);
}

function drawEffectThumb(g, type, t) {
  const def = EFFECT_BY_TYPE.get(type);
  if (def.group === 'Frame') g.drawImage(scenes[1], 0, 0);
  const under = def.demoOn ? [makeEffect(...def.demoOn)] : [];
  const clip = { start: 0, in: 0, effects: [...under, makeEffect(type, tileValues(type, t))] };
  stackLayers([{ canvas: scenes[0], alpha: 1, clip, t: 1.3 + (t || 0) }], g, THUMB.w, THUMB.h);
}
