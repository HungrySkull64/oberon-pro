'use strict';
// Draws text and shapes, for the preview and the export alike. Everything is in
// project pixels from the middle of the picture, and drawn as outlines at the size
// asked for, so it is sharp however large it is.
//
// `part` is what to draw: 'all' of it, only the 'stencil' (all it covers, solid, to
// cut with) or only the 'line' around it.

const textFont = (p) => `${p.lean} ${p.weight} ${p.size}px "${p.font.replace(/["\\]/g, '')}", sans-serif`;

// Gets a drawing context ready for this text's letters.
function setLetters(g, p) {
  g.font = textFont(p);
  g.letterSpacing = `${(p.spacing / 100) * p.size}px`;
  g.textAlign = p.align;
  g.textBaseline = 'middle';
}

let ruler = null; // a context to measure letters with
function textLayout(p) {
  ruler ||= document.createElement('canvas').getContext('2d');
  setLetters(ruler, p);
  return layOutText(p, (text) => ruler.measureText(text).width);
}

function shapePath(p) {
  const path = new Path2D();
  if (p.shape === 'oval') {
    path.ellipse(0, 0, p.w / 2, p.h / 2, 0, 0, 2 * Math.PI);
    return path;
  }
  const points = shapePoints(p, p.w, p.h);
  const radii = cornerRadii(points, p.shape === 'heart' ? 0 : p.round);
  const last = points[points.length - 1];
  path.moveTo((last[0] + points[0][0]) / 2, (last[1] + points[0][1]) / 2);
  points.forEach((at, i) => path.arcTo(...at, ...points[(i + 1) % points.length], radii[i]));
  path.closePath();
  return path;
}

// A color with an opacity in percent.
const withOpacity = (hex, percent) =>
  hex +
  Math.round(percent * 2.55)
    .toString(16)
    .padStart(2, '0');

// The fill for something w by h around the middle.
function fillStyle(g, p, w, h) {
  if (p.fill === 'none') return 'transparent';
  if (p.fill === 'color') return withOpacity(p.tone, p.see);
  const a = (p.slant * Math.PI) / 180;
  const reach = (Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))) / 2;
  const [x, y] = [Math.cos(a) * reach, Math.sin(a) * reach];
  const style =
    p.fill === 'glow'
      ? g.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h) / 2)
      : g.createLinearGradient(-x, -y, x, y);
  style.addColorStop(0, withOpacity(p.tone, p.see));
  style.addColorStop(p.middle / 100, withOpacity(mixColors(p.tone, p.tone2, 0.5), (p.see + p.see2) / 2));
  style.addColorStop(1, withOpacity(p.tone2, p.see2));
  return style;
}

function paintShape(g, p, part) {
  const path = shapePath(p);
  if (part !== 'line') {
    g.fillStyle = part === 'stencil' ? '#fff' : fillStyle(g, p, p.w, p.h);
    g.fill(path);
  }
  if (part !== 'stencil' && p.line > 0) g.stroke(path);
}

function paintText(g, p, part) {
  const { lines, w, h } = textLayout(p);
  setLetters(g, p);
  if (part === 'all' && p.back > 0) {
    const [bw, bh] = [w + 2 * p.backRoom, h + 2 * p.backRoom];
    const left = { left: -p.wide / 2, center: -w / 2, right: p.wide / 2 - w }[p.align] - p.backRoom;
    g.fillStyle = withOpacity(p.backTone, p.back);
    g.beginPath();
    g.roundRect(left, -bh / 2, bw, bh, (Math.min(bw, bh) / 2) * (p.backRound / 100));
    g.fill();
  }
  // Under the letters, so a thick outline doesn't eat into them.
  if (part !== 'stencil' && p.line > 0) for (const l of lines) g.strokeText(l.text, l.x, l.y);
  if (part === 'line') return;
  g.fillStyle = part === 'stencil' ? '#fff' : fillStyle(g, p, w, h);
  for (const l of lines) g.fillText(l.text, l.x, l.y);
}

// Draws a text or shape (`type`, with the values `p`) on a picture. `how` is the
// canvas's way of mixing it in.
function paintMade(g, type, p, part, how = 'source-over') {
  const { width, height } = g.canvas;
  const k = width / unitFrame(project).w;
  g.save();
  g.globalCompositeOperation = how;
  if (p.soft > 0) g.filter = `blur(${(p.soft * k) / 2}px)`;
  g.translate(width / 2, height / 2);
  g.scale(k, k);
  g.translate(p.x, p.y);
  g.rotate((p.turn * Math.PI) / 180);
  g.lineJoin = 'round';
  g.strokeStyle = p.lineTone;
  g.lineWidth = type === 'text' && part === 'all' ? 2 * p.line : p.line;
  (type === 'text' ? paintText : paintShape)(g, p, part);
  g.restore();
}
