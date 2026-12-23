'use strict';
// The rewind and fast forward buttons and what J and L do. Each press goes a step
// faster (playback/pace.js), and the button shows the speed.
const pressFast = (way) => activeMode().playAt(nextFast(paceNow(), way));
const pressPlay = (way) => activeMode().playAt(nextSpeed(paceNow(), way));

function showPace() {
  const speed = paceNow();
  for (const [id, way, sign, name] of [
    ['rewind', -1, '◀◀', 'Rewind'],
    ['fast', 1, '▶▶', 'Fast forward'],
  ]) {
    const on = way < 0 ? speed < 0 : speed > 1;
    $(id).textContent = on ? speedText(Math.abs(speed)) : sign;
    sayAs($(id), on ? `${name} at ${speedText(Math.abs(speed))}` : name);
    showPressed($(id), on);
  }
}

$('rewind').addEventListener('click', () => pressFast(-1));
$('fast').addEventListener('click', () => pressFast(1));
