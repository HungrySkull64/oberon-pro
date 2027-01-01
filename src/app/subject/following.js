'use strict';
// Following what is picked (picking.js) through the clip, and the part of the Adjust panel
// that starts it.

const BATCH = REEL_PART; // outlines put in the reel at once

const outlineOf = (reel, frame) => reelPart(reel, reelPartOf(frame)).get(frame);

// The reel with more outlines in it.
function moreReel(reel, outlines, picked) {
  const { rate, shape } = subjectVideo(picking.clip.m);
  return reelWith(reel, outlines, { id: crypto.randomUUID(), rate, shape, picked });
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
ob.subject.onFollowed((news) => followNews.take?.(news));

// Follows one way, adding to picking.reel. progress(frames) is told how many more are done.
async function followWay({ frame, end, things }, progress) {
  let batch = new Map();
  const keep = () => {
    if (batch.size) picking.reel = moreReel(picking.reel, batch, picking.reel.picked);
    batch = new Map();
  };
  // The answer can get here before the last of the news does, which would be lost.
  let heardAll;
  const allHeard = new Promise((done) => {
    heardAll = done;
  });
  followNews.take = ({ frames, seen, last }) => {
    if (last) heardAll();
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
    await ob.subject.follow({ frame, end, things: from });
    await allHeard;
    if (picking.on) keep();
  } finally {
    followNews.take = null;
  }
}

async function followSubject() {
  const { follow } = pickedForDef();
  if (follow) {
    follow(picking);
    return;
  }
  const { reel, ways } = plannedFollowing();
  if (!reel) return;
  Object.assign(picking, { reel, following: true, hover: null, stopping: false });
  showBrush(null);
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
  const { clip, owner, effect, reel, stopping } = picking;
  const { followed, followedHint } = pickedForDef();
  shelveReel(reel);
  commit();
  followed?.(owner, effect, reel, clip);
  owner.effects = withParam(owner.effects, effect, 'reel', reel.id);
  closePicking();
  lookChanged();
  setStatusHint(stopping ? 'Stopped. Pick again in Adjust to follow the rest' : followedHint);
}

function stopFollowing() {
  picking.stopping = true;
  ob.subject.stop();
}

// Is there anything to follow, or is it done?
const toFollow = () =>
  picking.changed ? 'all' : picking.reel && waysToGoOn(picking.reel, picking.range).length ? 'rest' : null;

function followOrFinish() {
  if (picking.following || picking.busy || !picking.outlines.length) return;
  if (toFollow()) followSubject();
  else if (picking.reel && picking.reel.id !== pickedFor().params.reel) finishFollowing();
  else closePicking();
}

// ---------- In the Adjust panel ----------

function subjectFace(c, e) {
  const reel = reelShelf.get(e.params.reel);
  const row = make('div', 'su-face');
  if (picking.on && picking.effect === e.id) {
    const says = canShowCut()
      ? 'Pick it on the picture. These settings show with Show cut out.'
      : 'Pick it on the picture.';
    row.append(make('span', 'su-note', says));
    return [row];
  }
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
