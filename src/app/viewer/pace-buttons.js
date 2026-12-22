'use strict';
// The rewind and fast forward buttons and what J and L do. Each press goes a step
// faster (playback/pace.js), and the button shows the speed.
const pressFast = (way) => activeMode().playAt(nextFast(paceNow(), way));
const pressPlay = (way) => activeMode().playAt(nextSpeed(paceNow(), way));

function showPace() {
  const speed = paceNow();
  for (const [id, way, sign] of [
    ['rewind', -1, '◀◀'],
    ['fast', 1, '▶▶'],
  ]) {
    const on = way < 0 ? speed < 0 : speed > 1;
    $(id).textContent = on ? speedText(Math.abs(speed)) : sign;
    $(id).classList.toggle('on', on);
  }
}

$('rewind').addEventListener('click', () => pressFast(-1));
$('fast').addEventListener('click', () => pressFast(1));
