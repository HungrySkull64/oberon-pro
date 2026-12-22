'use strict';
// The Cut tool. Clicking a clip cuts it, and its linked sound or picture when
// Linked is on. Alt cuts only the layer clicked; Shift cuts every track.
// While it hovers, a mark on each clip that would be cut shows exactly what
// a click will do (the rule itself is clipsToCut in edits.js).

const cutMarks = []; // one line per clip that would be cut
let cutHover = null; // the last pointer event over the tracks, for key changes

// How a click cuts with these keys held.
const cutHow = (e) => (e.shiftKey ? 'all' : e.altKey ? 'one' : 'linked');

const CUT_HINTS = {
  linked: 'Cut: this clip and its linked half · Alt: only this layer · Shift: every track',
  one: 'Cut: only this layer',
  all: 'Cut: every track',
};

// What a click here would cut, and where: { t, clips }, or null off a clip.
function cutPlan(e) {
  const el = e.target.closest && e.target.closest('.tl-clip');
  if (!el) return null;
  const t = snapTime(timeAtX(e.clientX), snapPoints(new Set(), true));
  return { t, clips: clipsToCut(clipById(+el.dataset.id), t, cutHow(e)) };
}

function cutAt(e) {
  const plan = cutPlan(e);
  if (!plan || !plan.clips.length) return;
  commit();
  for (const c of plan.clips) splitClip(c, plan.t);
  timelineChanged();
  showCutMarks(e);
}

function showCutMarks(e) {
  cutHover = e;
  const plan = cutPlan(e);
  if (!plan) return hideCutMarks();
  while (cutMarks.length < plan.clips.length) {
    const line = document.createElement('div');
    line.className = 'tl-razor';
    cutMarks.push(line);
  }
  cutMarks.forEach((line, i) => {
    const c = plan.clips[i];
    if (!c) return line.remove();
    const el = lanesEl.querySelector(`.tl-clip[data-id="${c.id}"]`);
    if (!el) return line.remove();
    const r = el.getBoundingClientRect();
    line.style.left = `${xOf(plan.t)}px`;
    line.style.top = `${r.top - contentEl.getBoundingClientRect().top}px`;
    line.style.height = `${r.height}px`;
    if (line.parentNode !== contentEl) contentEl.append(line);
  });
  setStatusHint(CUT_HINTS[cutHow(e)]);
}

function hideCutMarks() {
  cutHover = null;
  for (const line of cutMarks) line.remove();
}

// Holding or letting go of Alt or Shift changes the marks without a mouse move.
for (const type of ['keydown', 'keyup'])
  window.addEventListener(type, (e) => {
    if (tl.tool !== 'cut' || !cutHover || !['Alt', 'Shift'].includes(e.key)) return;
    const { target, clientX, clientY } = cutHover;
    showCutMarks({ target, clientX, clientY, altKey: e.altKey, shiftKey: e.shiftKey });
  });
