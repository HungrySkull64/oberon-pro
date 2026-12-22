'use strict';
// The Sound panel's loudness meter, and the loop that keeps the panel moving
// while something plays.
const METER_FLOOR = -54; // dB at the left end
const meter = { sides: null, shown: [METER_FLOOR, METER_FLOOR], room: '' };

// Listens in on what goes to the speakers, left and right.
function meterSides() {
  if (!audioCtx) return null;
  if (!meter.sides) {
    const split = audioCtx.createChannelSplitter(2);
    soundOut().connect(split);
    meter.sides = [0, 1].map((ch) => {
      const node = audioCtx.createAnalyser();
      node.fftSize = 2048;
      split.connect(node, ch);
      return { node, s: new Float32Array(node.fftSize) };
    });
  }
  return meter.sides;
}

function showMeter() {
  const sides = meterSides();
  if (!sides) return;
  sides.forEach(({ node, s }, ch) => {
    node.getFloatTimeDomainData(s);
    const peak = s.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
    const db = Math.max(METER_FLOOR, 20 * Math.log10(peak + 1e-9));
    // Jumps up at once and falls back slowly, so peaks can be read.
    meter.shown[ch] = Math.max(db, meter.shown[ch] - 0.7);
    const bar = $('snd-meter').children[ch].firstElementChild;
    bar.style.width = `${100 * Math.min(1, 1 - meter.shown[ch] / METER_FLOOR)}%`;
    bar.classList.toggle('hot', meter.shown[ch] > -0.5);
  });
}

function roomLoop() {
  requestAnimationFrame(roomLoop);
  watchRoomPart();
  if (!roomOpen()) return;
  const mode = activeMode();
  // The viewer can change what is shown without the timeline being drawn again.
  const now = [view.mode, src.m?.path, src.m?.markIn, src.m?.markOut, mode.playing()].join();
  if (now !== meter.room) {
    meter.room = now;
    $('snd-play').textContent = mode.playing() ? '■ Stop' : '▶ Play';
    renderRoom();
  }
  if (mode.playing()) followRoomHead(mode.time());
  placeRoomHead();
  showMeter();
}

// Turns the page when the playhead runs off the right.
function followRoomHead(t) {
  const width = roomEl.clientWidth;
  if (roomDrag || (roomX(t) >= 0 && roomX(t) <= width)) return;
  room.from = t - 20 / room.zoom;
  renderRoom();
}

requestAnimationFrame(roomLoop);
window.addEventListener('resize', renderRoom);
