'use strict';
// Sound that is kept for a moment once it is worked out. When a setting changes while
// the edit plays, what is queued is made again (playback/sound-queue.js): then only
// what the change touches has to be worked out anew, and the rest is still here. No page
// elements (test/mixer.test.js).

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Reads `player` (readAudio, mark, ended, stop), whose sound depends on the list that
// settings() gives. The pieces are a chain that only marks hold on to, as in recall.js.
// Nobody may change what readAudio gives.
function keptSound(player, settings) {
  let as = settings(); // what new pieces are made with
  let here = {}; // { back, s, as, next }: back is the way to just before the piece

  const forget = () => {
    here.back();
    Object.assign(here, { back: null, s: null, next: null });
  };
  return {
    // Takes note of changed settings. True if there are any, or `inside`: something
    // that the player itself reads from has changed.
    follow(inside) {
      const now = settings();
      if (!inside && sameList(now, as)) return false;
      as = now;
      return true;
    },
    readAudio(most) {
      if (here.s && here.as !== as) forget();
      if (!here.s) {
        here.back ||= player.mark();
        const s = player.readAudio(most);
        if (!s.length) return s;
        Object.assign(here, { s, as, next: {} });
      }
      const { s } = here;
      here = here.next;
      return s;
    },
    ended: () => !here.s && player.ended(),
    stop: () => player.stop(),
    // Unlike other marks, one that can be gone back to more than once.
    mark() {
      const was = here;
      return () => {
        here = was;
      };
    },
  };
}
