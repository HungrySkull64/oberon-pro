'use strict';
// The Touch up window: shows what would be cut from a clip and which finishing
// touches it gets, then does it as one undo step. What to cut is worked out
// in plan.js, and put on the timeline by apply.js. Several clips, stacked as a podcast
// is, are looked at together (stack-window.js).

const TOUCH_KEY = 'touchup';
const TOUCH_CHOICES = {
  ...{ ends: true, slips: true, pause: '1.5', frame: true, voice: true, fade: true, loud: true },
  ...{ lineUp: true, silent: 'out', switch: true }, // of a stack
};
const TOUCH_LISTS = ['pause', 'silent']; // picked from a list; the others are ticked
// clip: the one on the timeline, or null for media that isn't on it yet
// words: null until they are known      hears: there is a sound to go by
// stack: the layers, if it is several clips; m and clip are null then (stack-scan.js)
// peaks, hear: how loud it is, and the sound from one time to another, for found.js
// said: every word, in order (said.js)      out: the ids of those taken out by hand
// ticked: the cuts that were ticked or unticked by hand, and which it was
// look: { frame, voice }, each null when there is nothing to do; voice is undefined until it is known
const touch = {
  ...{ m: null, clip: null, stack: null, range: [0, 0], words: null, cuts: [], look: {} },
  ...{ said: [], out: new Set(), ticked: new Map() },
  how: { ...TOUCH_CHOICES },
};

const canTouchUp = (m) => !!m.info && !m.missing && m.kind !== 'image' && !isFolder(m) && !isSequence(m);

// What the button and the shortcut work on: the selected clip, else the one picked in Media.
function clipToTouch() {
  const [c] = selectedClips();
  if (c) return { clip: c, m: c.m };
  const [m] = bin.picked;
  return { clip: null, m: bin.picked.size === 1 && !isFolder(m) ? m : null };
}

// Why this can't be touched up right now, or null.
function touchTrouble({ clip, m }, hears) {
  if (!m || !canTouchUp(m)) return 'Click a video or sound first, then Touch up';
  const { picture, sound } = clip ? touchHalves(clip) : {};
  const tracks = clip ? [picture, sound].filter(Boolean).map((x) => x.track) : [trackFor(m)];
  if (tracks.some(trackLocked)) return 'That track is locked';
  return hears && !m.peaks ? 'Still reading its sound: try again in a moment' : null;
}

function openTouchup(clip = null, m = clip?.m) {
  if ((clip || !m) && countClips(selectedClips()) > 1) openStack();
  else openOne(m ? { clip, m } : clipToTouch());
}

function openOne(on) {
  const halves = on.clip ? touchHalves(on.clip) : { picture: true, sound: true };
  const hears = !!on.m?.info?.audio && !!halves.sound;
  const trouble = touchTrouble(on, hears);
  if (trouble) {
    setStatusHint(trouble);
    return;
  }
  activeMode().pause();
  const range = touchRange(on);
  startTouchup({ ...on, stack: null, range, hears, peaks: on.m.peaks, hear: (from, to) => hearMedia(on.m, from, to) });
  touch.look = {
    frame: halves.picture && on.m.info.video ? framing(on.m.info.video, project) : null,
    voice: hears ? undefined : null,
  };
  showTouchup();
  if (!hears) return;
  listenForWords();
  setUpVoice();
}

function startTouchup(on) {
  Object.assign(touch, { ...on, words: null, trouble: '', cuts: [], how: savedTouchChoices() });
  Object.assign(touch, { said: [], out: new Set(), ticked: new Map() });
  startWordView();
}

// The sound of media m from one time to another.
const hearMedia = (m, from, to) => {
  const out = Math.min(mediaLength(m), to);
  return readClipSound({ m, start: 0, in: 0, out }, from, out - from);
};

// The part of the media to work on: the clip's, or what is marked in Media.
function touchRange({ clip, m }) {
  if (clip) return [clip.in, clip.out];
  const marks = sourceMarksFor(m);
  return [marks.in ?? 0, marks.out ?? mediaLength(m)];
}

function savedTouchChoices() {
  try {
    const { quiet, ...saved } = JSON.parse(localStorage.getItem(TOUCH_KEY)) || {};
    // Up to 1.5.0 it was a tick, `quiet`: who had it off wants the microphones left alone.
    return { ...TOUCH_CHOICES, ...(quiet === false && { silent: 'keep' }), ...saved };
  } catch {
    return { ...TOUCH_CHOICES };
  }
}

// Still open, with the touch-up not done yet.
const isChoosing = () => !$('touchup').hidden && !$('touchup').dataset.stage;
// Still the same window as when it worked on this range, not closed or opened again.
const isTouching = (range) => touch.range === range && isChoosing();

// Listens to how the clip was recorded, and sets up the effect that cleans its voice.
async function setUpVoice() {
  const { clip, m, range } = touch;
  const heard = { ...(clip && touchHalves(clip).sound), m, start: 0, in: range[0], out: range[1], effects: [] };
  const voice = await tunedEffect('rescue', heard).catch(() => null);
  if (!isTouching(range)) return;
  touch.look.voice = voice;
  $('tu-voice-row').hidden = !voice;
  showTouchSums();
}

async function listenForWords() {
  const { m, range } = touch;
  const stillHere = () => isTouching(range);
  showListening(0);
  try {
    const words = await wordsOf(m, (share) => stillHere() && showListening(share));
    if (!stillHere() || !words) return;
    touch.words = words.filter((w) => w.from >= range[0] && w.from < range[1]);
  } catch (e) {
    if (!stillHere()) return;
    touch.words = [];
    wordsFailed(e);
  }
  $('tu-listening').hidden = true;
  planTouchup();
}

function wordsFailed(e) {
  touch.trouble = 'The words could not be read, so this goes by the sound alone.';
  setStatus(`Speech recognition: ${e.message}`);
}

function showListening(share, doing = 'Listening for slips…') {
  $('tu-listening').hidden = false;
  $('tu-fill').style.width = `${share * 100}%`;
  $('tu-doing').textContent = `${doing} ${Math.floor(share * 100)}%`;
}

// ---------- What it shows ----------

function showTouchup() {
  const { how, m } = touch;
  if (m) $('tu-title').textContent = `Touch up ${m.name}`;
  for (const key of Object.keys(TOUCH_CHOICES))
    $(`tu-${key}`)[TOUCH_LISTS.includes(key) ? 'value' : 'checked'] = how[key];
  showTouchRows();
  $('tu-listening').hidden = true;
  setTouchStage('');
  $('touchup').hidden = false;
  for (const el of document.body.children) if (el !== $('touchup')) el.inert = true;
  planTouchup();
  $('tu-cancel').focus();
}

// Only the choices that mean something here.
function showTouchRows() {
  const { look, stack } = touch;
  $('tu-frame-row').hidden = !look.frame;
  $('tu-voice-row').hidden = look.voice === null;
  $('tu-loud-row').hidden = !touch.hears;
  $('tu-layers').hidden = !stack;
  for (const key of ['lineUp', 'silent', 'switch']) $(`tu-${key}-row`).hidden = !look[key];
}

// The cuts in one clip.
function planClip(how) {
  const { peaks, words, range } = touch;
  const known = how.slips || how.gone.size ? words : null;
  return planCuts({ peaks, perSecond: WAVE_PER_SECOND, words: known, range, how });
}

const sameCut = (c) => `${c.kind} ${c.from.toFixed(2)}`;

// Everything to cut: what is found, and the words taken out by hand.
function allCuts() {
  const { how, stack, out } = touch;
  const lists = stack ? stack.layers.map((l) => ownWords(l, stack.podcast)) : [touch.words];
  touch.said = saidIn(lists);
  const gone = new Set(touch.said.filter((w) => out.has(w.id)).map((w) => w.word));
  const plan = { ends: how.ends, slips: how.slips, pause: +how.pause, gone };
  const hand = handCuts(touch.said, out, touchSound());
  if (stack) markTalkedOver(hand, touch.said, stack.layers);
  return withHandCuts(stack ? planStack(plan) : planClip(plan), hand);
}

const touchSound = () => ({ peaks: touch.peaks, perSecond: WAVE_PER_SECOND, range: touch.range });

// Works the cuts out again, keeping what was chosen by hand.
function planTouchup() {
  const { hears, ticked } = touch;
  touch.cuts = (hears ? allCuts() : []).map((c) => ({ ...c, on: ticked.get(sameCut(c)) ?? c.sure }));
  $('tu-wave').hidden = !hears;
  if (hears) listFound(touch, touch.cuts, tickCut);
  showWordView();
  showTouchSums();
}

// A cut was ticked or unticked in the list. Unticking words puts them back.
function tickCut(c) {
  rememberWords();
  if (c.kind !== 'words') {
    touch.ticked.set(sameCut(c), c.on);
    showWordView();
    showTouchSums();
    return;
  }
  const row = touch.cuts.indexOf(c);
  for (const id of c.ids) touch.out.delete(id);
  planTouchup();
  const boxes = $('tu-list').querySelectorAll('input');
  (boxes[Math.min(row, boxes.length - 1)] || $('tu-cancel')).focus();
}

const cutsOn = () => touch.cuts.filter((c) => c.on);

function showTouchSums() {
  if (touch.hears) drawFound(touch, touch.cuts);
  const { how, look, words } = touch;
  const listening = (how.slips && !words) || (how.voice && look.voice === undefined);
  const waiting = touch.scanning || (touch.hears && listening);
  const whole = touch.range[1] - touch.range[0];
  const left = whole - cutSeconds(cutsOn());
  const sums = `${clockText(whole)} becomes ${clockText(left)}`;
  $('tu-note').textContent = [
    touch.trouble,
    waiting ? '' : touch.cuts.length ? `${sums}.` : 'Nothing to cut.',
    'Everything can be changed on the timeline afterwards.',
  ]
    .filter(Boolean)
    .join(' ');
  $('tu-go').disabled = $('tu-export').disabled = waiting || left <= 0;
}

// ---------- Closing and doing it ----------

function closeTouchup() {
  stopCut();
  stopWords();
  $('touchup').hidden = true;
  for (const el of document.body.children) el.inert = false;
}

// Puts one clip's touch-up on the timeline: gives [from, to], or null.
function doClip(cuts) {
  const { m, range, how, look } = touch;
  const c = touch.clip || addClip(m, null, trackEnd(trackFor(m)), range[0], range[1], true);
  if (!c) return null;
  return touchUpClip(c, cuts, { frame: how.frame && look.frame, voice: how.voice && look.voice, fade: how.fade });
}

async function doTouchup(thenExport) {
  const cuts = cutsOn();
  stopCut();
  stopWords();
  setMode('timeline');
  commit();
  const done = touch.stack ? doStack(cuts) : doClip(cuts);
  if (!done) {
    closeTouchup();
    return;
  }
  timelineChanged();
  programSeek(done[0]);
  followPlayhead();
  const moments = touch.hears && touch.how.loud ? await checkLoud(done) : null;
  const finish = () => finishTouchup(done, { cuts, moments, thenExport });
  if (moments?.length) showLoud(moments, finish);
  else finish();
}

function finishTouchup([from, to], { cuts, moments, thenExport }) {
  const { m, stack } = touch;
  closeTouchup();
  const did = [`${joinedCuts(cuts).length} cuts`, `${clockText(to - from)} long`, loudText(moments || [])];
  const name = m ? m.name : `${stack.layers.length} layers`;
  setStatusHint(`Touched up ${name}: ${did.filter(Boolean).join(', ')}. Ctrl+Z undoes it`);
  if (!thenExport) return;
  Object.assign(tl, { markIn: from, markOut: to });
  renderRuler();
  openExport((m || stack.layers[0].clip.m).name.replace(/\.[^.]+$/, ''));
}

// ---------- Controls ----------

for (const key of Object.keys(TOUCH_CHOICES)) {
  $(`tu-${key}`).addEventListener('change', (e) => {
    touch.how[key] = TOUCH_LISTS.includes(key) ? e.target.value : e.target.checked;
    localStorage.setItem(TOUCH_KEY, JSON.stringify(touch.how));
    if (key === 'lineUp') placeStack();
    planTouchup();
  });
}
$('t-touchup').addEventListener('click', () => openTouchup());
const leaveTouchup = () => closeLoud() || closeTouchup();
$('tu-cancel').addEventListener('click', leaveTouchup);
$('tu-go').addEventListener('click', () => closeLoud() || doTouchup(false));
$('tu-export').addEventListener('click', () => doTouchup(true));

window.addEventListener(
  'keydown',
  (e) => {
    if ($('touchup').hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') leaveTouchup();
    else if (isChoosing()) wordKey(e);
  },
  true,
);
