'use strict';
// The loudness meter beside the timeline, always in view. It shows what goes to the
// speakers, left and right. What it shows is worked out in levels.js.
const meter = { sides: null, levels: [newLevel(), newLevel()], word: newWord(), playing: false, last: 0, shown: '' };

const METER_ABOUT = {
  '': 'How loud it is, left and right. The line rests at the latest peak',
  Quiet: 'Quiet: hard to hear on a phone. Turn the volume up a little',
  Good: 'Good: loud enough, and nothing is cut off',
  'Too loud': 'Too loud: the top of the sound is being cut off, which crackles. Turn something down',
};
const LIGHT_ABOUT = 'Red on top: it was too loud since you last pressed play';

// Listens in on what goes to the speakers, left and right.
function meterSides() {
  if (!audioCtx) return null;
  if (!meter.sides) {
    const split = audioCtx.createChannelSplitter(2);
    soundOut().connect(split);
    meter.sides = [0, 1].map((ch) => {
      const node = audioCtx.createAnalyser();
      node.fftSize = 8192;
      split.connect(node, ch);
      return { node, s: new Float32Array(node.fftSize) };
    });
  }
  return meter.sides;
}

// The loudest of the last `seconds`: all since the frame before, even when frames come slowly.
function sideDb({ node, s }, seconds) {
  node.getFloatTimeDomainData(s);
  const latest = s.subarray(-Math.max(2048, Math.ceil(seconds * audioCtx.sampleRate)));
  return levelDb(latest.reduce((most, x) => Math.max(most, Math.abs(x)), 0));
}

function buildMeter() {
  $('meter-scale').append(
    ...METER_MARKS.map((db) => {
      const mark = make('span', '', db);
      mark.style.bottom = `${100 * meterHeight(db)}%`;
      return mark;
    }),
  );
}

function meterLoop(now) {
  requestAnimationFrame(meterLoop);
  const since = (now - meter.last) / 1000;
  const seconds = Math.min(0.1, since);
  meter.last = now;
  const sides = meterSides();
  if (!sides) return;
  const loud = sides.map((side) => sideDb(side, since));
  const playing = activeMode().playing();
  // The lights stay on to be seen, until it plays again.
  if (playing && !meter.playing) meter.levels.forEach((l) => (l.over = false));
  meter.playing = playing;
  loud.forEach((db, ch) => moveLevel(meter.levels[ch], db, seconds));
  moveWord(meter.word, Math.max(...loud), seconds, playing);
  showMeters();
}

function showMeters() {
  const { levels, word } = meter;
  const heights = levels.map((l) => [l.bar, l.line].map((db) => `${(100 * meterHeight(db)).toFixed(1)}%`));
  // Nothing is touched while all is still.
  const overs = levels.map((l) => l.over);
  const shown = [heights, overs, word.word].join();
  if (shown === meter.shown) return;
  meter.shown = shown;
  heights.forEach(([bar, line], ch) => {
    const tall = $('meter-bars').children[ch];
    tall.style.setProperty('--bar', bar);
    tall.style.setProperty('--line-at', line);
    $('meter-over').children[ch].classList.toggle('on', overs[ch]);
  });
  $('meter').dataset.word = word.word;
  $('meter').title = METER_ABOUT[word.word] + (overs.includes(true) ? `\n${LIGHT_ABOUT}` : '');
  $('meter-word').textContent = word.word;
}

buildMeter();
requestAnimationFrame(meterLoop);
