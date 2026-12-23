'use strict';
// The Mixer panel: a strip for every track with sound, side by side, and one for the
// whole mix. What a strip holds is in strips.js, its parts are made in strip-view.js.

const mixerEl = $('mixer-strips');
const mixerShowing = () => mixerEl.offsetParent !== null;

function renderMixer() {
  if (!dockFind(layout.tree, 'mixer')) return;
  // Building it again would take the keyboard away from a control in it.
  const held = mixerEl.contains(document.activeElement) && document.activeElement.dataset.part;
  const scrolled = mixerEl.scrollLeft;
  const longest = Math.max(0, ...[...mixerTracks().map((t) => t.id), MIX].map((id) => stripEffects(id).length));
  $('mixer').style.setProperty('--rows', Math.min(3, longest));
  mixerEl.replaceChildren(...mixerTracks().map((t) => stripView(t.id)));
  $('mixer-mix').replaceChildren(stripView(MIX));
  if (!mixerEl.firstChild) mixerEl.append(make('div', 'mx-empty', 'Every track with sound gets a strip here'));
  mixerEl.scrollLeft = scrolled;
  if (held) $('mixer').querySelector(`[data-part="${held}"]`)?.focus();
  mixerMeters.shown.clear();
}

// Opens the mixer with a strip picked, from anywhere.
function openMixer(id) {
  showPanel('mixer');
  renderMixer();
  pickStrip(id);
}

// ---------- Meters ----------

const mixerMeters = {
  levels: new Map(), // strip id -> [left, right], each as in sound/levels.js
  most: new Map(), // strip id -> the highest peak in dB since playing began
  shown: new Map(), // strip id -> what was drawn last
  last: 0,
};

function mixerLoop(now) {
  requestAnimationFrame(mixerLoop);
  const seconds = Math.min(0.1, (now - mixerMeters.last) / 1000);
  mixerMeters.last = now;
  if (!mixerShowing()) return;
  const t = progClock();
  for (const strip of $('mixer').querySelectorAll('.mx-strip')) moveStripMeter(strip, t, seconds);
}

function moveStripMeter(strip, t, seconds) {
  const { id } = strip.dataset;
  const { levels, most, shown } = mixerMeters;
  if (!levels.has(id)) levels.set(id, [newLevel(), newLevel()]);
  const peaks = prog.playing ? stripMeters.peak(id, t, Math.max(0.02, seconds * pace.speed)) : [0, 0];
  const loud = peaks.map(levelDb);
  levels.get(id).forEach((level, ch) => moveLevel(level, loud[ch], seconds));
  if (prog.playing) most.set(id, Math.max(most.get(id) ?? METER_FLOOR, ...loud));
  const marks = levels.get(id).map((l) => (100 * (l.bar <= METER_FLOOR ? 0 : faderPlace(l.bar))).toFixed(1));
  const top = most.get(id) ?? METER_FLOOR;
  const now = [...marks, top.toFixed(1)].join();
  if (shown.get(id) === now) return;
  shown.set(id, now);
  [...strip.querySelectorAll('.mx-meter i')].forEach((bar, ch) => bar.style.setProperty('--bar', `${marks[ch]}%`));
  const peak = strip.querySelector('.mx-peak');
  peak.textContent = top <= METER_FLOOR ? '' : top.toFixed(1);
  peak.classList.toggle('over', top > TOO_LOUD);
}

function forgetPeaks() {
  mixerMeters.most.clear();
  mixerMeters.shown.clear();
}

requestAnimationFrame(mixerLoop);
