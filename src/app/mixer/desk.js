'use strict';
// The edit's sound, all tracks and clips mixed. The engine makes it on a thread of its own
// (engine/core/src/mix/), so that neither has to wait for the other: this orders it piece by
// piece, a few ahead, as planned in plan.js. The preview, the export and a sequence opened by
// itself all read this. No page elements here (test/mixer.test.js).

const fail = (why) => {
  throw new Error(why);
};
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Reads the edit's sound from timeline time `from`, as the engine's players do (readAudio, ended,
// stop), without an end: after the last clip comes silence, with what the effects still hold.
// While a piece isn't made yet, readAudio gives nothing. Also:
//   mark()       gives the way back to this moment. The sound from there on is made again
//   follow()     takes note of settings that changed; true if there are any
//   hurry(on)    the next piece is needed at once: a file that isn't decoded in time is silent
//   waitingFor   the media it had to wait for last
// `ahead`: pieces ordered before they are read. `back`: seconds that marks can go back.
// `only`: a clip to be heard alone. `meters`: what is shown how loud every piece is.
// `trouble(why)`: a file can't be read. Without it that is an error, as a finished video must
// not go on without the sound.
function mixedEdit(from, { ahead = 2, back = 0, only, meters, trouble = fail } = {}) {
  const pages = Math.ceil((back * AUDIO_RATE) / MIX_PAGE);
  const pieces = orderedPieces(from, { ahead, back: pages, only, meters, trouble });
  let here = { number: 0, used: 0 }; // the piece being read, and how many of its samples were
  let s = null; // its sound, once it is made
  let settings = null;

  const goBack = (place) => {
    here = { ...place };
    s = null;
    pieces.forget(place.number);
  };
  return {
    readAudio(most) {
      settings ||= mixSettings();
      s ||= pieces.make(here.number);
      if (!s) return NO_SOUND;
      const part = s.slice(here.used, here.used + most - (most % 2));
      here.used += part.length;
      if (here.used >= s.length) {
        here = { number: here.number + 1, used: 0 };
        s = null;
      }
      return part;
    },
    ended: () => false,
    stop: pieces.stop,
    mark() {
      const was = { ...here };
      return () => goBack(was);
    },
    follow() {
      const now = mixSettings();
      if (!settings || sameList(now, settings)) return false;
      settings = now;
      goBack(here); // what was ordered but not read yet has the old ones
      return true;
    },
    hurry: pieces.hurry,
    get waitingFor() {
      return pieces.waitingFor();
    },
  };
}

// The pieces of the mix, each MIX_PAGE long, ordered `ahead` of the one asked for. forget(n)
// has them made again from piece n on, which can be `back` pieces ago.
function orderedPieces(from, { ahead, back, only, meters, trouble }) {
  const keep = ahead + back + 1;
  const mixer = ob.openMixer(keep);
  const streams = streamNumbers();
  const plans = new Map(); // piece number -> the plan before it
  let plan = mixPlan(0, from, only);
  let ordered = 0;

  const orderNext = () => {
    plans.set(ordered++, copyPlan(plan));
    plans.delete(ordered - keep - 2);
    const order = emptyOrder();
    orderMix(plan, ordered, { order, streams, hasMeters: !!meters });
    mixer.order(order);
  };
  return {
    // The sound of piece `number`, or null while it isn't made. They are given in order.
    make(number) {
      while (ordered <= number + ahead) orderNext();
      const made = mixer.take();
      if (made?.trouble) trouble(made.trouble);
      if (made && meters) noteLevels(meters, made, { from, number, about: streams.about });
      return made && made.sound;
    },
    forget(number) {
      if (number >= ordered) return;
      mixer.back(number);
      plan = plans.get(number);
      ordered = number;
    },
    stop: () => mixer.stop(),
    hurry: (on) => mixer.hurry(on),
    waitingFor: () => streams.about(mixer.waitingFor())?.m || null,
  };
}

// What the sound depends on that can change while it plays.
const mixSettings = () => [
  ...[stripEffects(MIX), project.volume, project.mono],
  ...TRACKS.flatMap((t) => [trackHeard(t.id), t.level, t.pan, t.duck, stripEffects(t.id)]),
  ...tl.clips.filter(hasSound).flatMap((c) => clipEffects(c, 'audio')),
];

// Shows the meters how loud a piece was. It can have more pages of a track than its own one.
function noteLevels(meters, made, { from, number, about }) {
  const timeOf = (page) => from + (page * MIX_PAGE) / AUDIO_RATE;
  for (const { stream, page, peaks } of made.meters) meters.peaksOf(about(stream)?.id ?? MIX, peaks, timeOf(page));
  meters.hear(made.powers, timeOf(number) - made.waiting / AUDIO_RATE);
}
