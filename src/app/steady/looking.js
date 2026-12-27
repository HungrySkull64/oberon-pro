'use strict';
// Finds how the camera moved in clips with the Steady effect, one clip after another in the
// background, so the edit can go on. The engine does the work (engine/core/src/motion.rs).

const looking = {
  now: null, // { id, m, first, end, done, started }: the effect and video under way
  left: new Set(), // ids of effects that were stopped or failed: not tried again by themselves
};
const LOOK_FRAMES = 30; // at a time, so that stopping is quick

// The frames of clip c, or of the parts it was cut into, that are to be known.
const shakeFrames = (c, e) => framesToSteady(framesToWatch(c, e.id), mediaFps(c.m), mediaLength(c.m));

// Is it known how the camera moved in all that clip c shows?
function isLookedAt(c, { params: { motion } }) {
  if (!isMotion(motion) || !isMotionOf(motion, c.m)) return false;
  const [first, end] = clipFrames(c);
  // A file can end a little before it says.
  return motion.first <= first && (motion.end ?? motionEnd(motion)) >= end;
}

const canSteady = (c) => c.m.kind === 'video' && !!c.m.info?.video && !c.m.missing;
const needsLook = (c) => {
  const e = findEffect(c, 'steady');
  return !!e && canSteady(c) && !looking.left.has(e.id) && !isLookedAt(c, e);
};

// Call it when there may be clips to look at.
const lookForShake = newestWins(async () => {
  for (;;) {
    const c = tl.clips.find(needsLook);
    if (!c) break;
    if (speedCheck.job) await pause(300);
    else await lookAtClip(c, findEffect(c, 'steady'));
  }
});

async function lookAtClip(c, e) {
  const { m } = c;
  const { width, height, fpsNum, fpsDen } = m.info.video;
  const [first, end] = shakeFrames(c, e);
  const job = { id: e.id, m, first, end, done: 0, started: performance.now() };
  looking.now = job;
  showLooking();
  renderEffects();
  try {
    const size = { width, height, fpsNum, fpsDen };
    const told = await shakeIn(ob.findMotion({ path: pictureFile(m), ...size, first, end }), job);
    if (!told) return;
    if (!job.done) throw new Error('no pictures could be read');
    const about = { of: motionOwner(m), rate: [fpsNum, fpsDen], shape: [width, height], first, end };
    keepMotion(job, motionFrom(told, about));
    setStatusHint(`${clipName(c)} is steady now`);
  } catch (err) {
    looking.left.add(e.id);
    setStatusHint(`${clipName(c)} could not be steadied: ${errorText(err)}`);
  } finally {
    looking.now = null;
    showLooking();
    lookChanged();
  }
}

// Everything the engine tells, or null if it is no longer wanted.
async function shakeIn(finder, job) {
  const told = [];
  for (;;) {
    const list = await finder.next(LOOK_FRAMES);
    if (looking.left.has(job.id) || !clipsWithEffect(job.id).length) return null;
    if (!list.length) return told;
    told.push(list);
    job.done += list.length / TOLD_PARTS;
    showLooking();
  }
}

function keepMotion({ id, m }, motion) {
  for (const c of clipsWithEffect(id)) if (c.m === m) c.effects = withParam(c.effects, id, 'motion', motion);
}

function stopLooking() {
  if (looking.now) looking.left.add(looking.now.id);
}

// An export waits for this, or some clips would still shake.
async function shakeFound(job) {
  while (looking.now && !job.stopped) {
    $('ex-what').textContent = `${$('shake-says').textContent}…`;
    await pause(200);
  }
  job.began = job.started = performance.now();
}

// ---------- What is shown of it ----------

function showLooking() {
  const job = looking.now;
  $('shake-bar').hidden = !job;
  if (!job) return;
  const share = Math.min(1, job.done / Math.max(1, job.end - job.first));
  const left = timeLeft((performance.now() - job.started) / 1000, share);
  $('shake-says').textContent = `Steadying ${job.m.name}${left && ` · ${left}`}`;
  $('shake-fill').style.width = `${share * 100}%`;
}

$('shake-stop').addEventListener('click', stopLooking);

// What the edge costs, in words.
function steadyNote(e) {
  const zoom = Math.round((steadyZoom(e) - 1) * 100);
  if (zoom >= Math.round(e.params.most)) return `Zoomed in ${zoom}%. Allow more to make it steadier`;
  return zoom ? `Zoomed in ${zoom}% to hide the edges` : 'Not zoomed in';
}

// The top of Steady in the Adjust panel: how far it is, and what it did.
function steadyFace(c, e) {
  const row = make('div', 'su-face');
  const says = (text) => make('span', 'su-note', text);
  if (!canSteady(c)) row.append(says('There is no video here to steady'));
  else if (isLookedAt(c, e)) {
    const note = says('');
    const show = () => {
      note.textContent = steadyNote(effectOf(c, e.id));
    };
    show();
    adjust.all.push({ show });
    row.append(note);
  } else if (looking.left.has(e.id)) {
    const again = make('button', 'btn', 'Steady it');
    again.title = 'Looks through the clip for how the camera moved';
    again.addEventListener('click', () => {
      looking.left.delete(e.id);
      lookForShake();
    });
    row.append(again);
  } else row.append(says('Finding how the camera moved…'));
  return [row];
}

// From the clip's menu.
const steadyClip = () => addFx({ kind: 'video', type: 'steady' });
