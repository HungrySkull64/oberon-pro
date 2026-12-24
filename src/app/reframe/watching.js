'use strict';
// Finds the subject of clips with the Reframe effect, one clip after another in the
// background, so the edit can go on. The work is done by src/main/subject/watcher.js.

const watching = {
  list: [], // jobs still to do; the first is the one under way
  running: false,
  told: [], // looks and cuts of the one under way so far, for the progress
  frames: 1, // how many that one has
  started: 0, // when it was, in ms
  done: 0, // clips finished since the list was last empty
};

// The effect with this id wherever it is: in any sequence, and in what Undo and Redo hold,
// so that undoing something else doesn't lose what was found meanwhile. Cutting a clip in
// two or copying a sequence leaves more than one.
function clipsWithEffect(id) {
  const works = sequences.map((s) => (s === stage.now ? tl : s.work));
  const clips = works.flatMap((w) => [...w.clips, ...[...w.undo, ...w.redo].flatMap((step) => step.clips)]);
  return clips.filter((c) => c.effects.some((e) => e.id === id));
}

const effectNow = (id) => clipsWithEffect(id)[0]?.effects.find((e) => e.id === id);

function keepTrack(id, track) {
  for (const c of clipsWithEffect(id)) c.effects = withParam(c.effects, id, 'track', track);
}

const canWatch = (c) => canIsolate(c) && !c.m.missing;

// Is all of what the clip shows in its track?
const isWatched = (c, track) => {
  const [first, end] = clipFrames(c);
  return track.first <= first && track.end >= end;
};

// The frames of the clip, and of others on the timeline with the very same effect: the parts
// of a clip that was cut in two share it.
function framesToWatch(c, id) {
  const all = tl.clips.filter((x) => x.m === c.m && x.effects.some((e) => e.id === id)).map(clipFrames);
  return [Math.min(...all.map(([first]) => first)), Math.max(...all.map(([, end]) => end))];
}

// Clip c was given the effects of clips `from`: a Reframe of another video, or of another
// part of it, has to find the subject anew.
function watchPasted(c, from) {
  const e = findEffect(c, 'reframe');
  if (!e || !canWatch(c) || (from.some((x) => x.m === c.m) && isTrack(e.params.track) && isWatched(c, e.params.track)))
    return;
  const fresh = { ...e, id: makeEffect('reframe').id, params: { ...e.params, track: null } };
  c.effects = c.effects.map((x) => (x === e ? fresh : x));
  watchClip(c, fresh.id);
}

// Has the subject of clip c found for its Reframe effect `id`. `pick`: { frame, things } to
// follow what was picked instead.
function watchClip(c, id, pick) {
  if (!canWatch(c)) return;
  watching.list = watching.list.filter((job, i) => job.id !== id || (i === 0 && watching.running));
  const [first, end] = framesToWatch(c, id);
  watching.list.push({ id, name: clipName(c), video: subjectVideo(c.m), first, end, pick });
  runWatching();
  renderEffects();
}

// What was picked for Reframe (subject/picking.js) is followed in the background too.
function watchPicked({ clip, effect, frame, things }) {
  closePicking();
  watchClip(clip, effect, { frame, things });
}

const runWatching = newestWins(async () => {
  watching.running = true;
  while (watching.list.length) {
    const [job] = watching.list;
    if (picking.on) {
      await pause(300); // the model is busy with that
      continue;
    }
    if (effectNow(job.id)) await watchOne(job);
    if (watching.list[0] === job && !job.again) watching.list.shift();
    job.again = false;
    renderEffects();
  }
  watching.running = false;
  watching.done = 0;
  if (!picking.on) ob.subject.close(); // it takes much memory
  showWatching();
});

async function watchOne(job) {
  const { id, video, pick } = job;
  const old = pick && effectNow(id).params.track;
  const part = old && framesOfPick(old, pick.frame);
  const [first, end] = part || [job.first, job.end];
  // A pick is for its shot. Where the shots are not known, that is found out first.
  const things = part && pick;
  Object.assign(watching, { told: [], started: performance.now(), frames: end - first });
  showWatching();
  try {
    const told = await ob.subject.watch({ video, first, end, ...things });
    if (!watching.list.includes(job)) return; // stopped
    if (!told) {
      job.again = true;
      return;
    }
    const track = part ? trackWith(old, told, part, pick.frame) : trackFrom(told, { rate: video.rate, first, end });
    keepTrack(id, track);
    job.again = !!pick && !part;
    if (!job.again) watching.done++;
    if (watching.list.length === 1 && !job.again) setStatusHint(watchedHint(track));
    lookChanged();
  } catch (e) {
    if (!watching.list.includes(job)) return;
    if (picking.on) job.again = true;
    else setStatusHint(`The subject could not be found: ${errorText(e)}`);
  }
}

function watchedHint(track) {
  if (!track.looks.length) return 'No clear subject found, so the middle shows. Pick one in Adjust';
  return 'Reframed. If it follows the wrong thing somewhere, stop there and pick the right one in Adjust';
}

ob.subject.onWatched((looks) => {
  watching.told.push(...looks);
  showWatching();
});

// Picking a subject needs the model at once.
function pauseWatching() {
  if (watching.running) ob.subject.stop();
}

function stopWatching() {
  watching.list.length = 0;
  ob.subject.stop();
  showWatching();
  renderEffects();
}

// An export waits for this, or some clips would show only their middle.
async function subjectsFound(job) {
  while (watching.list.length && !job.stopped) {
    $('ex-what').textContent = `${$('rf-says').textContent}…`;
    await pause(200);
  }
  job.began = job.started = performance.now();
}

// ---------- What is shown of it ----------

function shareWatched() {
  const at = watching.told.map((l) => l.frame); // a pick is followed ahead, and then back
  return at.length ? Math.min(1, (Math.max(...at) - Math.min(...at) + 1) / watching.frames) : 0;
}

function showWatching() {
  const { list, done, started } = watching;
  const bar = $('rf-bar');
  const [job] = list;
  bar.hidden = !job || picking.on;
  if (bar.hidden) return;
  const share = shareWatched();
  const many = done + list.length;
  const left = timeLeft((performance.now() - started) / 1000, share);
  const which = many > 1 ? ` · clip ${done + 1} of ${many}` : left && ` · ${left}`;
  $('rf-says').textContent = `Following the subject of ${job.name}${which}`;
  $('rf-fill').style.width = `${((done + share) / many) * 100}%`;
}

$('rf-stop').addEventListener('click', stopWatching);

// The top of Reframe in the Adjust panel: what it follows, and changing that.
function reframeFace(c, e) {
  const { track } = e.params;
  const row = make('div', 'su-face');
  const known = isTrack(track);
  const button = (text, title, action, cls = '') => {
    const b = make('button', `btn${cls}`, text);
    b.title = title;
    b.addEventListener('click', action);
    return b;
  };
  if (!canWatch(c)) {
    row.append(make('span', 'su-note', 'Shows the middle. Use Move across to place it'));
    return [row];
  }
  if (watching.list.some((job) => job.id === e.id)) {
    row.append(make('span', 'su-note', 'Finding the subject…'));
    return [row];
  }
  const find = button('Find the subject', 'Looks for who or what the clip is about', () => {
    watchClip(c, e.id);
    renderEffects();
  });
  const pick = button(known ? 'Follow something else…' : 'Pick it…', 'Click it on the picture', () =>
    pickSubject(c, e.id),
  );
  const whole = known && isWatched(c, track);
  row.append(...(whole ? [pick] : [find, pick]));
  if (known && !whole) row.append(make('span', 'su-note', 'Not followed through the whole clip'));
  if (whole && !track.looks.length) row.append(make('span', 'su-note', 'No clear subject found'));
  return [row];
}
