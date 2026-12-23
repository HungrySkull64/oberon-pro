'use strict';
// How fast the viewer plays: the steps faster and slower keys and buttons take, and
// keeping sound and picture right at them. No page elements here (test/pace.test.js);
// viewer/pace-buttons.js has the buttons, playback/rewind.js plays backwards.
const FAST = [1.5, 2, 2.5, 3, 4, 5];

// speed: seconds of the edit that go by in one, below 0 while rewinding. on: playing, or
// about to. Stopping puts it back to normal.
const pace = { speed: 1, on: false };
const setPace = (speed) => Object.assign(pace, { speed, on: true });
const endPace = () => Object.assign(pace, { speed: 1, on: false });
const paceNow = () => (pace.on ? pace.speed : 0);

// The speed after `now` (0 when stopped) for another press one way: 1 is forwards, -1
// backwards. Turning round starts at normal speed; the last step is the fastest.
function nextSpeed(now, way) {
  if (now * way <= 0) return way;
  return way * (FAST.find((x) => x > Math.abs(now)) ?? FAST.at(-1));
}

// The same for the fast buttons, which are never at normal speed.
const nextFast = (now, way) => nextSpeed(now * way > 0 ? now : way, way);

// Reads `player` (readAudio, ended, stop) at the speed things play now, without
// changing its pitch.
function atPace(player) {
  const { speed } = pace;
  return speed === 1 ? player : stretched(player, 0, 0, (t) => Math.round(t * speed * AUDIO_RATE));
}

const BEHIND_MOST = 400; // ms a picture may trail the sound at high speed
const RESTART = 0.3; // seconds that starting again takes, about

// Big videos can be too much to decode this fast. Then the picture skips ahead, or it
// would trail further and further. v: { player, behind }, playing media time t, of
// which `rate` seconds go by in one (below 0: backwards).
function keepUp(v, t, rate, now = performance.now()) {
  const easy = rate > 0 && rate <= 1;
  if (easy || v.player.frameReady(t)) {
    v.behind = null;
    return;
  }
  v.behind ??= now;
  if (now - v.behind < BEHIND_MOST) return;
  v.behind = null;
  v.player.start(Math.max(0, t + RESTART * rate), rate < 0);
}
