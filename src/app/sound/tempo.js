'use strict';
// A song's tempo: found by the engine the first time it is wanted, and kept on
// the media as m.beat = { bpm, first, sure, mine } (mine: the user set it).

const SURE_BEAT = 0.15; // below this, what was found is no steady beat
const tempoAsked = new Map(); // media -> the promise of its tempo

const steadyBeat = (m) => (m.beat && (m.beat.mine || m.beat.sure >= SURE_BEAT) ? m.beat : null);

// Settles once the media's tempo is known, or can't be.
function findTempo(m) {
  if (m.beat || !m.info?.audio || m.missing || isSequence(m)) return Promise.resolve();
  if (!tempoAsked.has(m)) {
    const asked = wc.beats(m.path).then(
      (found) => {
        m.beat ||= found || { bpm: 0, first: 0, sure: 0 };
        renderClips();
      },
      () => {
        tempoAsked.delete(m);
      },
    );
    tempoAsked.set(m, asked);
  }
  return tempoAsked.get(m);
}

// Beat blends can't be played in step until both songs' tempos are known.
function findBlendTempos() {
  for (const c of tl.clips) {
    const before = c.tinKind === 'beat' && c.tin > 0 && prevAdjacent(c);
    if (before) [before, c].forEach((x) => findTempo(x.m));
  }
}

function setTempo(m, change) {
  const bpm = Math.max(30, Math.min(300, change.bpm ?? m.beat?.bpm ?? 0));
  m.beat = { first: 0, sure: 1, ...m.beat, ...change, bpm, mine: true };
  programEdited();
  renderClips();
}

// The tempo a clip is heard at.
const heardBpm = (c) => c.m.beat.bpm * speedOf(c);
const tempoText = (bpm) => `${+bpm.toFixed(2)} BPM`;

// The menu on the tempo button. `at` is the playhead's place in the media, or
// null when it is somewhere else.
function tempoMenu(m, at, x, y) {
  const known = m.beat?.bpm > 0;
  const times = (k, label) => ({
    label: known ? `${label}: ${tempoText(m.beat.bpm * k)}` : label,
    disabled: !known,
    action: () => setTempo(m, { bpm: m.beat.bpm * k }),
  });
  openMenu(x, y, [
    { heading: 'Tempo' },
    {
      input: 'Type beats a minute…',
      action: (text) => {
        if (parseFloat(text) > 0) setTempo(m, { bpm: parseFloat(text) });
      },
    },
    times(2, 'Twice as fast'),
    times(0.5, 'Half as fast'),
    { line: true },
    {
      label: 'A bar starts at the playhead',
      disabled: !known || at === null,
      action: () => setTempo(m, { first: at % (240 / m.beat.bpm) }),
    },
    {
      label: 'Find it again',
      action: () => {
        m.beat = null;
        tempoAsked.delete(m);
        findTempo(m);
      },
    },
  ]);
}
