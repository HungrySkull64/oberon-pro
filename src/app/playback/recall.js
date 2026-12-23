'use strict';
// Going back a little in a clip's sound, so that what was read already can be made
// again with other settings (sound-queue.js). Everything a clip's sound passes through
// has a mark(), which gives a function that takes it back to that moment, to be called
// at most once. No page elements here (test/recall.test.js).

// An engine player that can go back to a mark. The pieces read are kept as a chain that
// is only held on to by the marks, so those nobody can go back to are let go.
function recalled(player) {
  let here = {}; // { s, next }, both missing until it is read
  return {
    start: (t) => player.start(t),
    readAudio(most) {
      if (!here.s) {
        const s = player.readAudio(most);
        if (!s.length) return s;
        Object.assign(here, { s, next: {} });
      }
      const s = here.s.slice(); // whoever gets it changes it
      here = here.next;
      return s;
    },
    ended: () => !here.s && player.ended(),
    stop: () => player.stop(),
    mark() {
      const was = here;
      return () => {
        here = was;
      };
    },
  };
}
