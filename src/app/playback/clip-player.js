'use strict';
// A player for the picture of a clip on the timeline: its media's player (makePlayer), which
// draws the pictures in between for a clip with smooth slow motion (timeline/in-between.js).

// `opts`: see makePlayer. `every`: when pictures are needed, if not at the project's rate.
function clipPlayer(c, size, opts, every) {
  const player = makePlayer(c.m, size, opts);
  if (!isSmooth(c)) return player;
  let [way, end] = [1, 0]; // which way the media goes, and the time of the last picture listed
  const start = (s, back) => {
    const times = timesToShow(c, s, back, every);
    [way, end] = [back ? -1 : 1, times.at(-1)];
    player.startSmooth(times);
  };
  // Goes on with the next pictures of a very long clip. At its end they stay the same.
  const goOn = (s) => {
    if ((s - end) * way > 1e-3 && timesToShow(c, s, way < 0, every).length > 1) start(s, way < 0);
  };
  return {
    ...player,
    start,
    frameReady(s) {
      goOn(s);
      return player.frameReady(s);
    },
    drawFrameAt(s, canvas) {
      goOn(s);
      return player.drawFrameAt(s, canvas);
    },
  };
}
