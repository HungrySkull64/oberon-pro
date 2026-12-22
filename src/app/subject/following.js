'use strict';
// Following what is picked (picking.js) through the clip, the bar under the picture that
// starts it, and the Isolate effect's part of the Adjust panel.

const BATCH = REEL_PART; // outlines put in the reel at once

const outlineOf = (reel, frame) => reelPart(reel, reelPartOf(frame)).get(frame);

// The reel with more outlines in it.
function moreReel(reel, outlines, picked) {
  const { rate, shape } = subjectVideo(picking.clip.m);
  return reelWith(reel, outlines, { rate, shape, picked }, { ...reelTools, id: crypto.randomUUID() });
}

// What there is to do: { ways, reel }, with the picks made in this frame in the reel.
function plannedFollowing() {
  const { reel, frame, range, changed, outlines } = picking;
  if (!changed || !outlines.length)
    return { reel, ways: reel ? waysToGoOn(reel, range).map((way) => ({ ...way, things: null })) : [] };
  // Picking far from what was followed before starts anew.
  const joins = reel && frame >= reel.first - 1 && frame <= reelEnd(reel);
  const old = joins ? reel : null;
  const picked = [...new Set([...(old?.picked || []), frame])];
  const ways = waysToFollow(frame, range, picked).map((way) => ({ ...way, things: picking.things }));
  return { reel: moreReel(old, new Map([[frame, outlineAround(outlines)]]), picked), ways };
}

const followNews = { take: null }; // who wants to hear how it goes
wc.subject.onFollowed((news) => followNews.take?.(news));

// Follows one way, adding to picking.reel. progress(frames) is told how many more are done.
async function followWay({ frame, end, things }, progress) {
  let batch = new Map();
  const keep = () => {
    if (batch.size) picking.reel = moreReel(picking.reel, batch, picking.reel.picked);
    batch = new Map();
  };
  followNews.take = ({ frames, seen }) => {
    if (!picking.following) return;
    for (const f of frames) {
      batch.set(f.frame, f.outline);
      if (batch.size >= BATCH) keep();
    }
    if (seen) {
      pickView.loadSmall(seen);
      pickView.draw(frames[frames.length - 1].outline);
    }
    progress(frames.length);
  };
  try {
    const from = things || [{ points: [], base: outlineOf(picking.reel, frame) }];
    await wc.subject.follow({ frame, end, things: from });
    if (picking.on) keep();
  } finally {
    followNews.take = null;
  }
}

async function followSubject() {
  const { reel, ways } = plannedFollowing();
  if (!reel) return;
  Object.assign(picking, { reel, following: true, hover: null, stopping: false });
  const all = framesToFollow(ways);
  const started = performance.now();
  let done = 0;
  const progress = (n) => {
    done += n;
    showFollowing(done / all, (performance.now() - started) / 1000);
  };
  showFollowing(0);
  try {
    for (const way of ways) if (picking.on && !picking.stopping) await followWay(way, progress);
  } catch (e) {
    pickingFailed(e);
  }
  if (picking.on) finishFollowing();
}

// Puts the outlines on the clip and shows the result.
function finishFollowing() {
  const { clip, effect, reel, stopping } = picking;
  shelveReel(reel);
  commit();
  clip.effects = withParam(clip.effects, effect, 'reel', reel.id);
  closePicking();
  lookChanged();
  setStatusHint(
    stopping ? 'Stopped. Pick again in Adjust to follow the rest' : 'Isolated. Put something on the track below it',
  );
}

function startOver() {
  Object.assign(picking, { reel: null, things: [], outlines: [], before: [], changed: false, hover: null });
  drawPicking();
}

// ---------- The bar ----------

function showFollowing(share, seconds = 0) {
  showPickBar();
  const left = timeLeft(seconds, share); // plan.js
  $('su-fill').style.width = `${share * 100}%`;
  $('su-says').textContent = `Following… ${Math.floor(share * 100)}%${left && ` · ${left}`}`;
}

function pickAdvice() {
  if (picking.busy) return picking.busy;
  if (!picking.outlines.length) return 'Click who or what to keep, or drag a box around it';
  return 'Click to add more · Alt+click to take away';
}

function showPickBar() {
  const { following, outlines, reel, changed, range } = picking;
  $('su-progress').hidden = $('su-stop').hidden = !following;
  $('su-again').hidden = following || !outlines.length;
  $('su-cancel').hidden = $('su-go').hidden = following;
  if (following) return;
  $('su-says').textContent = pickAdvice();
  const rest = !changed && reel && waysToGoOn(reel, range).length;
  const still = range[1] - range[0] === 1;
  $('su-go').textContent = rest ? 'Follow the rest' : still || (reel && !changed) ? 'Done' : 'Follow through the clip';
  $('su-go').disabled = !!picking.busy || !outlines.length;
}

$('su-go').addEventListener('click', () => {
  if (picking.changed || waysToGoOn(picking.reel, picking.range).length) followSubject();
  else closePicking();
});
$('su-stop').addEventListener('click', () => {
  picking.stopping = true;
  wc.subject.stop();
});
$('su-cancel').addEventListener('click', closePicking);
$('su-again').addEventListener('click', startOver);

// ---------- In the Adjust panel ----------

function subjectFace(c, e) {
  const reel = reelShelf.get(e.params.reel);
  const row = make('div', 'su-face');
  const button = make('button', reel ? 'btn' : 'btn primary', reel ? 'Correct it…' : 'Pick the subject…');
  button.title = reel
    ? 'Go to where it goes wrong first: a correction carries on from there'
    : 'Click it on the picture';
  button.addEventListener('click', () => pickSubject(c, e.id));
  const missing = e.params.reel && !reel;
  const rest = reel && waysToGoOn(reel, clipFrames(c)).length;
  const says = missing ? 'Its outline is missing: pick it again' : rest ? 'Not followed through the whole clip' : '';
  row.append(button, make('span', 'su-note', says));
  return [row];
}
