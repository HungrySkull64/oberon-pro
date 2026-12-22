'use strict';
// The loudness meters: the tall one beside the timeline, always in view, and the
// small one in the Sound panel. Both show what goes to the speakers, left and
// right. What they show is worked out in levels.js.
const meter = { sides: null, levels: [newLevel(), newLevel()], word: newWord(), last: 0, shown: '' };

const METER_ABOUT = {
  '': 'How loud it is, left and right. The line rests at the latest peak',
  Quiet: 'Quiet: hard to hear on a phone. Turn the volume up a little',
  Good: 'Good: loud enough, and nothing is cut off',
  'Too loud': 'Too loud: the top of the sound is being cut off, which crackles. Turn something down',
};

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

function sideDb({ node, s }) {
  node.getFloatTimeDomainData(s);
  return levelDb(s.reduce((most, x) => Math.max(most, Math.abs(x)), 0));
}

function buildMeter() {
  $('meter-scale').append(
    ...METER_MARKS.map((db) => {
      const mark = document.createElement('span');
      mark.textContent = db;
      mark.style.bottom = `${100 * meterHeight(db)}%`;
      return mark;
    }),
  );
}

function meterLoop(now) {
  requestAnimationFrame(meterLoop);
  const seconds = Math.min(0.1, (now - meter.last) / 1000);
  meter.last = now;
  const sides = meterSides();
  if (!sides) return;
  const loud = sides.map(sideDb);
  loud.forEach((db, ch) => moveLevel(meter.levels[ch], db, seconds));
  moveWord(meter.word, Math.max(...loud), seconds, activeMode().playing());
  showMeters();
}

function showMeters() {
  const { levels, word } = meter;
  const heights = levels.map((l) => [l.bar, l.line].map((db) => `${(100 * meterHeight(db)).toFixed(1)}%`));
  // Nothing is touched while all is still.
  const shown = [heights, word.word].join();
  if (shown === meter.shown) return;
  meter.shown = shown;
  heights.forEach(([bar, line], ch) => {
    const tall = $('meter-bars').children[ch];
    tall.style.setProperty('--bar', bar);
    tall.style.setProperty('--line-at', line);
    $('snd-meter').children[ch].firstElementChild.style.width = bar;
  });
  $('meter').dataset.word = word.word;
  $('meter').title = METER_ABOUT[word.word];
  $('meter-word').textContent = word.word;
}

buildMeter();
requestAnimationFrame(meterLoop);
