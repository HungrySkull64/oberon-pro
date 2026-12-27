'use strict';
// A podcast or talk recorded on several microphones or cameras, stacked on the tracks:
// which layer does what, who is talking when, and what to cut from all of them at once.
// No page elements here (test/touchup-stack.test.js). Times are seconds from the start
// of the stack.
//
// A layer is one clip with sound: { peaks, words, from, to, pictured }, with
//   peaks     how loud it is from the start of the stack on, `perSecond` times a second
//   words     what is heard in it, or null if unknown
//   from, to  where it lies
//   pictured  it has a picture too
// The engine (engine/core/src/talk/) says the rest:
//   role      'talk'    someone's voice                    'copy'  only hears what the others do
//             'music'   plays on, and isn't cut            'sound' anything else that is heard
//             'idle'    a camera or microphone without talk
//   loud      how loud its own voice is
//   turns     when its own person talks, as [from, to]

// Finds out what each layer is and who talks when, and sets it on them. Gives how `loudest`
// it is over all of them, and when anything but music is `heard`, as [from, to].
function readLayers(layers, perSecond) {
  const asked = layers.map(({ peaks, from, to, words, pictured }) => ({
    ...{ peaks, from, to, pictured: !!pictured },
    ...(words && { words: words.length }),
  }));
  const { layers: read, loudest, heard } = ob.readTalk(asked, perSecond);
  read.forEach(({ role, loud, turns }, i) => Object.assign(layers[i], { role, loud, turns: runsOf(turns) }));
  return { loudest, heard: runsOf(heard) };
}

// Is this people talking on more than one microphone?
const isPodcast = (layers) => layers.filter((l) => l.role === 'talk').length > 1;

// ---------- Who is talking ----------

const TALK_EDGE = [0.15, 0.35]; // seconds kept open before and after it

const shared = (runs, a, b) => runs.reduce((sum, [x, y]) => sum + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

// When this layer is only in the way, as [from, to]: its person isn't talking.
function quietTimes(l) {
  const out = [];
  let at = l.from;
  for (const [a, b] of [...l.turns.map(([x, y]) => [x - TALK_EDGE[0], y + TALK_EDGE[1]]), [l.to, l.to]]) {
    if (a - at > 0.4) out.push([at, a]);
    at = Math.max(at, b);
  }
  return out;
}

// How much of the talking each does, 0 to 1.
function shareOfTalk(l, layers) {
  const time = (x) => shared(x.turns, 0, Infinity);
  return (
    time(l) /
    Math.max(
      0.01,
      layers.reduce((sum, x) => sum + time(x), 0),
    )
  );
}

// ---------- What to cut ----------

// One person's slips. Where another talks through it, or it was only heard through the
// other's microphone, cutting would take out what that one says.
function slipsOf(l, talking, perSecond) {
  return slipCuts(l.words, l.peaks, perSecond, [l.from, l.to]).flatMap((c) => {
    const own = shared(l.turns, c.from, c.to);
    const others = talking.filter((x) => x !== l).map((x) => shared(x.turns, c.from, c.to));
    if (Math.max(0, ...others) > own) return [];
    return [others.some((s) => s > 0.25) ? { ...c, sure: false, over: true } : c];
  });
}

// Everything found, as planCuts gives it: a pause is one only when everyone is quiet.
// `heard`: from readLayers.
function planTogether(layers, heard, perSecond, how) {
  const talking = layers.filter((l) => l.role === 'talk');
  if (!talking.length) return [];
  const range = [Math.min(...talking.map((l) => l.from)), Math.max(...talking.map((l) => l.to))];
  const known = talking.every((l) => l.words);
  const words = known ? talking.flatMap((l) => l.words).sort((a, b) => a.from - b.from) : null;
  const slips = how.slips && known ? talking.flatMap((l) => slipsOf(l, talking, perSecond)) : null;
  return cutsFrom({ runs: heard, words, slips, range, how });
}
