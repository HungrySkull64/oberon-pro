'use strict';
// What is around the picture while a subject is picked (picking.js): the tools above it,
// the button beside the subject that follows it, and what it says below.

const pickTools = {
  away: false, // clicks take away instead of adding
  brush: false, // paints instead of clicking
  radius: 0.03, // the brush's, of the picture's width
  cutOut: false, // shows the subject cut out
};

// A round cursor with a plus or a minus in it.
function pickCursor(away) {
  const sign = away ? 'M8 13h10' : 'M8 13h10M13 8v10';
  const line = (width, color) => `<path d="${sign}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
  const circle = `<circle cx="13" cy="13" r="10.5" fill="#0b0b12" fill-opacity=".55" stroke="#0b0b12" stroke-width="4"/>`;
  const ring = `<circle cx="13" cy="13" r="10.5" fill="none" stroke="${away ? '#e8e8f2' : '#3ee6c8'}" stroke-width="2"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26">${circle}${ring}${line(2.5, '#e8e8f2')}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 13 13, crosshair`;
}
const PICK_CURSORS = { add: pickCursor(false), away: pickCursor(true) };

function setPickTools(changes) {
  Object.assign(pickTools, changes);
  picking.hover = null;
  showBrush(null);
  drawPicking();
}

function startPickTools() {
  Object.assign(pickTools, { away: false, brush: false, cutOut: false });
  Object.assign(pickMouse, { alt: false, at: null });
  forgetSize();
  dropDrag();
}

// Only an effect that cuts has something to show before it is followed.
const canShowCut = () => !!pickedForDef().cuts;

function pickAdvice() {
  const { busy, outlines } = picking;
  if (busy) return busy;
  const { picksWhat = 'to follow' } = pickedForDef();
  if (pickTools.brush) return takesAway() ? 'Paint over what to take away' : `Paint over what ${picksWhat}`;
  if (takesAway())
    return outlines.length
      ? 'Click a part to take it away · Scroll for a smaller or larger part'
      : 'Nothing is picked yet';
  if (!outlines.length)
    return `Click who or what ${picksWhat}, or drag a box around it · Scroll for a smaller or larger piece`;
  return 'Click to add more · Hold Alt to take parts away';
}

function showPickTools() {
  if (!picking.on) return;
  const { following, outlines, before, busy } = picking;
  const away = takesAway();
  showPressed($('su-add'), !away);
  showPressed($('su-away'), away);
  showPressed($('su-click'), !pickTools.brush);
  showPressed($('su-brush'), pickTools.brush);
  showPressed($('su-cut'), pickTools.cutOut);
  $('su-cut').hidden = !canShowCut();
  $('su-radius').hidden = !pickTools.brush;
  $('su-radius').value = Math.log(pickTools.radius / BRUSH.least) / Math.log(BRUSH.most / BRUSH.least);
  $('su-undo').disabled = !before.length || !!busy;
  $('su-again').disabled = !outlines.length || !!busy;
  document.querySelector('.su-tools').inert = following;
  $('su-ring').classList.toggle('away', away);
  pickView.canvas.style.cursor = following ? 'default' : PICK_CURSORS[away ? 'away' : 'add'];
  $('su-progress').hidden = $('su-stop').hidden = !following;
  if (!following) $('su-says').textContent = pickAdvice();
  showGo();
}

// Follow is right by the subject: above it, or else below it, or else at the picture's top.
function showGo() {
  const go = $('su-go');
  const { outlines, following, range } = picking;
  const bounds = outlines.length && !pickMouse.stroke ? boundsOf(outlineAround(outlines)) : null;
  go.hidden = following || !bounds;
  if (go.hidden) return;
  const still = range[1] - range[0] === 1;
  const what = toFollow();
  const says = still || !what ? 'Done' : what === 'rest' ? 'Follow the rest' : 'Follow through the clip';
  sayAs(go, says).textContent = `${says} ⏎`;
  go.disabled = !!picking.busy;
  const area = $('subject').getBoundingClientRect();
  const r = pickView.canvas.getBoundingClientRect();
  const [left, top, right, bottom] = bounds;
  const [w, h, gap] = [go.offsetWidth / 2, go.offsetHeight, 10];
  const middle = r.left + ((left + right) / 2) * r.width;
  const above = r.top + top * r.height - gap - h;
  const below = r.top + bottom * r.height + gap;
  const y = above >= r.top ? above : below + h <= r.bottom ? below : r.top + gap;
  go.style.left = `${Math.max(r.left + w + gap, Math.min(r.right - w - gap, middle)) - area.left}px`;
  go.style.top = `${y - area.top}px`;
}

function showFollowing(share, seconds = 0) {
  showPickTools();
  const left = timeLeft(seconds, share); // plan.js
  $('su-fill').style.width = `${share * 100}%`;
  $('su-says').textContent = `Following… ${Math.floor(share * 100)}%${left && ` · ${left}`}`;
}

const PICK_BUTTONS = {
  'su-add': () => setPickTools({ away: false }),
  'su-away': () => setPickTools({ away: true }),
  'su-click': () => setPickTools({ brush: false }),
  'su-brush': () => setPickTools({ brush: true }),
  'su-cut': () => setPickTools({ cutOut: !pickTools.cutOut }),
  'su-undo': undoPick,
  'su-again': startOver,
  'su-cancel': closePicking,
  'su-stop': stopFollowing,
  'su-go': followOrFinish,
};
for (const [id, act] of Object.entries(PICK_BUTTONS))
  $(id).addEventListener('click', () => {
    $(id).blur(); // the keys are for the picture
    act();
  });
$('su-radius').addEventListener('input', (e) => {
  pickTools.radius = BRUSH.least * (BRUSH.most / BRUSH.least) ** +e.target.value;
});
new ResizeObserver(() => picking.on && showGo()).observe(pickView.canvas);
