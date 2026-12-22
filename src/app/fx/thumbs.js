'use strict';
// The small pictures in the Effects panel: each effect at work on a sample scene.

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

// Draws an item's thumbnail; `t` moves it along (seconds since the mouse came over).
function drawThumb(cv, item, t) {
  scenes ||= [sampleScene(false), sampleScene(true)];
  const g = cv.getContext('2d');
  const { w, h } = THUMB;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  if (item.kind === 'audio') {
    drawSoundThumb(g, item);
    return;
  }
  if (item.sound) {
    drawBlendThumb(g, item.type, t);
    return;
  }
  if (item.kind === 'transition') {
    const p = t === null ? (/^(black|white)$/.test(item.type) ? 0.3 : 0.5) : Math.min(1, (t % 1.8) / 1.2);
    const tr = { type: item.type, dir: 'left', p, alone: false };
    stackLayers(
      [false, true].map((arriving) => {
        const transitions = [{ ...tr, arriving }];
        return { canvas: scenes[+arriving], alpha: dissolveAlpha(transitions), t: 0, transitions };
      }),
      g,
      w,
      h,
    );
    return;
  }
  const def = EFFECT_BY_TYPE.get(item.type);
  if (def.group === 'Frame') g.drawImage(scenes[1], 0, 0);
  const under = def.demoOn ? [makeEffect(...def.demoOn)] : [];
  const clip = { start: 0, in: 0, effects: [...under, makeEffect(item.type, def.demo)] };
  stackLayers([{ canvas: scenes[0], alpha: 1, clip, t: 1.3 + (t || 0) }], g, w, h);
}

// Two waveforms, one giving way to the other as the mix does it. `t` runs a
// line along them.
function drawBlendThumb(g, type, t) {
  const { w, h } = THUMB;
  g.fillStyle = '#13131d';
  g.fillRect(0, 0, w, h);
  const levels = MIX_LEVELS[SOUND_TRANSITION_BY_TYPE.get(type).mix] || MIX_LEVELS[type === 'smart' ? 'bass' : 'smooth'];
  const echo = type === 'echo';
  for (let x = 0; x < w; x += 4) {
    const p = between(x / w, 0.15, 0.85);
    const beat = 1 - ((x % 24) / 24) * 0.7;
    const hit = Math.floor(x / 24) - 4;
    const first = echo ? (hit < 0 ? 1 : Math.pow(0.6, hit + 1)) : levels.leaving(p);
    const second = echo ? +(hit >= 0) : levels.arriving(p);
    const wild = type === 'dissolve' ? 0.6 + 0.4 * Math.sin(x * 1.7) : beat;
    g.fillStyle = '#8b7cff';
    g.fillRect(x, h * 0.48 - first * wild * h * 0.36, 2.5, Math.max(1, first * wild * h * 0.36));
    g.fillStyle = '#3ee6c8';
    g.fillRect(x, h * 0.52, 2.5, Math.max(1, second * wild * h * 0.36));
  }
  if (type === 'smart') {
    g.fillStyle = '#e8e8f2';
    g.font = '22px sans-serif';
    g.fillText('✦', w - 28, 26);
  }
  if (t === null) return;
  g.fillStyle = '#e8e8f2';
  g.fillRect(((t % 1.8) / 1.8) * w, 0, 1.5, h);
}

// A few drum-like hits, 0.6 seconds long.
function sampleHits() {
  const frames = 28800;
  const s = new Float32Array(frames * 2);
  for (const [at, loud, hz] of [
    [0, 0.75, 90],
    [0.2, 0.35, 700],
    [0.32, 0.6, 180],
  ]) {
    for (let i = Math.floor(at * FX_RATE); i < frames; i++) {
      const x = i / FX_RATE - at;
      const v = loud * Math.exp(-x * 16) * Math.sin(2 * Math.PI * hz * x);
      s[2 * i] += v;
      s[2 * i + 1] += v;
    }
  }
  return { s, frames };
}

// Sound effects show what they do to those hits.
function drawSoundThumb(g, item) {
  const { w, h } = THUMB;
  const { s: hits, frames } = sampleHits();
  const def = EFFECT_BY_TYPE.get(item.type);
  const s = withSoundEffects([makeEffect(item.type, def.demo)], hits, 0);
  g.fillStyle = '#13131d';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#3ee6c8';
  const per = Math.floor(frames / (w / 4));
  for (let x = 0; x < w / 4; x++) {
    let l = 0;
    let r = 0;
    for (let i = x * per; i < (x + 1) * per; i++) {
      l = Math.max(l, Math.abs(s[2 * i]));
      r = Math.max(r, Math.abs(s[2 * i + 1]));
    }
    const up = Math.max(1, Math.min(1, l) * h * 0.46);
    const down = Math.max(1, Math.min(1, r) * h * 0.46);
    g.fillRect(x * 4, h / 2 - up, 2.5, up + down);
  }
}
