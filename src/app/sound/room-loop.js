'use strict';
// The loop that keeps the Sound panel moving while something plays.
let roomSeen = ''; // what the panel was last drawn for

function roomLoop() {
  requestAnimationFrame(roomLoop);
  watchRoomPart();
  if (!roomOpen()) return;
  const mode = activeMode();
  // The viewer can change what is shown without the timeline being drawn again.
  const now = [view.mode, src.m?.path, src.m?.markIn, src.m?.markOut, mode.playing()].join();
  if (now !== roomSeen) {
    roomSeen = now;
    $('snd-play').textContent = mode.playing() ? '■ Stop' : '▶ Play';
    sayAs($('snd-play'), mode.playing() ? 'Stop' : 'Play');
    renderRoom();
  }
  if (mode.playing()) followRoomHead(mode.time());
  placeRoomHead();
}

// Turns the page when the playhead runs off the right.
function followRoomHead(t) {
  const width = roomEl.clientWidth;
  if (roomDrag || (roomX(t) >= 0 && roomX(t) <= width)) return;
  room.from = t - 20 / room.zoom;
  renderRoom();
}

requestAnimationFrame(roomLoop);
