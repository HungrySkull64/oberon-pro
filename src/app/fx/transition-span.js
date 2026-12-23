'use strict';
// Where each transition lies in time, how it runs, and which one is picked. No
// page elements here (test/transitions.test.js).
//
// A transition is kept on a clip: `tin` and `tout` are its length in seconds at
// the clip's start and end. Next to each, with the same first letters:
//   tinKind   its style              tinDir   which way it moves
//   tinSet    its style's settings   (transition-settings.js)
//   tinPace   how evenly it runs     tinAt    % of it that comes before the cut
// It is named by its holder: { clip, side: 'tin' or 'tout' }.

// The clip and side that hold the transition at one end of c. Between two
// touching clips it belongs to the later one's start.
function transitionHolder(c, side) {
  const n = side === 'tout' && nextAdjacent(c);
  return n ? { clip: n, side: 'tin' } : { clip: c, side };
}

const hasTransition = ({ clip, side }) => clip[side] > 0;
// Does it lead from one clip into the next, rather than fade one in or out?
const joinsClips = ({ clip, side }) => side === 'tin' && !!prevAdjacent(clip);
const cutTime = ({ clip, side }) => (side === 'tin' ? clip.start : clipEnd(clip));

// How much of a clip's first transition comes before its start (0..1).
const shareBefore = (c) => (prevAdjacent(c) ? (c.tinAt ?? 50) / 100 : 0);

function transitionSpan({ clip, side }) {
  const from = side === 'tin' ? clip.start - clip.tin * shareBefore(clip) : clipEnd(clip) - clip.tout;
  return { from, to: from + clip[side] };
}

// ---------- How it runs ----------

const PACES = [
  ['even', 'Evenly'],
  ['soft', 'Slow, fast, slow'],
  ['late', 'Slow, then fast'],
  ['early', 'Fast, then slow'],
];

// How far through a transition is (0..1) when x of its time has gone.
function paced(pace, x) {
  const p = Math.max(0, Math.min(1, x));
  if (pace === 'soft') return p * p * (3 - 2 * p);
  if (pace === 'late') return p * p;
  if (pace === 'early') return 1 - (1 - p) * (1 - p);
  return p;
}
function transitionProgress(holder, t) {
  const { clip, side } = holder;
  return paced(clip[`${side}Pace`], (t - transitionSpan(holder).from) / clip[side]);
}

// ---------- Changing it ----------

// Puts a transition on one end of a clip, or gives the one there another style.
function setTransition(c, end, type) {
  const { clip, side } = transitionHolder(c, end);
  if (!(clip[side] > 0)) {
    clip[side] = DEFAULT_TRANSITION;
    delete clip[`${side}Set`]; // left from one that was removed
  }
  setKind({ clip, side }, type);
}

// Drags one edge ('from' or 'to') to time t. Between two clips the other edge
// moves as much the other way, unless `oneSide`.
function stretchTransition(holder, edge, t, oneSide) {
  const { clip, side } = holder;
  const cut = cutTime(holder);
  const least = frameDur();
  const part = edge === 'from' ? shareBefore(clip) : 1 - shareBefore(clip);
  const reach = Math.max(0, edge === 'from' ? cut - t : t - cut);
  if (!joinsClips(holder)) clip[side] = Math.max(least, reach);
  else if (!oneSide && part > 0.01) clip[side] = Math.max(least, reach / part);
  else {
    const { from, to } = transitionSpan(holder);
    const before = edge === 'from' ? reach : cut - from;
    const after = edge === 'to' ? reach : to - cut;
    if (before + after < least) return;
    clip.tin = before + after;
    clip.tinAt = (before / clip.tin) * 100;
  }
  fitTransitions();
}

// Slides one between two clips so that it starts at `from`. It always touches the cut.
function slideTransition({ clip }, from) {
  const at = ((clip.start - from) / clip.tin) * 100;
  clip.tinAt = Math.max(0, Math.min(100, Math.round(at * 10) / 10));
}

// ---------- The one that is picked ----------

// `alone`: without the one at the same place on the clip's linked half.
function pickTransition({ clip, side }, alone) {
  tl.selected.clear();
  tl.trans = { id: clip.id, side, alone };
}

// The transition picked on the timeline, and the one that goes with it on the
// linked half. Picking any clip lets go of it.
function pickedTransitions() {
  const clip = tl.trans && !tl.selected.size && clipById(tl.trans.id);
  if (!clip || !unlocked(clip)) return [];
  const first = { clip, side: tl.trans.side };
  if (!hasTransition(first) || transitionHolder(clip, first.side).clip !== clip) return [];
  return tl.trans.alone ? [first] : [first, ...linkedTransition(first)];
}

function linkedTransition(holder) {
  const half = withLinked([holder.clip]).find((c) => c !== holder.clip);
  if (!half || !unlocked(half)) return [];
  const other = transitionHolder(half, holder.side);
  return hasTransition(other) && Math.abs(cutTime(other) - cutTime(holder)) < 1e-6 ? [other] : [];
}

function removeTransitions(holders) {
  if (!holders.length) return;
  commit();
  for (const { clip, side } of holders) clip[side] = 0;
  tl.trans = null;
  timelineChanged();
}

// What to call it: sound has its own (sound/sound-transitions.js).
function transitionName(holder) {
  const { clip, side } = holder;
  const kind = kindOf(holder);
  const plainFade = trackKind(clip.track) === 'audio' || (kind === 'dissolve' && !joinsClips(holder));
  if (!plainFade) return TRANSITION_BY_TYPE.get(kind).name;
  if (joinsClips(holder)) return SOUND_TRANSITION_BY_TYPE.get(soundStyleOf(clip)).name;
  return side === 'tin' ? 'Fade in' : 'Fade out';
}
