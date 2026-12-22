'use strict';
// The transitions there are between two sounds, as the Effects panel, Adjust and
// the menus list them. On a clip each is a tinKind and, for blends, a tinMix.
// No page elements here (test/mixes.test.js).

const SOUND_TRANSITIONS = [
  { type: 'dissolve', name: 'Crossfade', about: 'One sound fades out as the next fades in. Works on anything' },
  {
    type: 'smart',
    name: 'Smart Blend',
    about: 'For two songs: picks the best place and way to mix them, with their beats in step',
  },
  {
    type: 'smooth',
    name: 'Beat Blend',
    about: 'For two songs: a long crossfade with their beats in step',
    mix: 'smooth',
  },
  {
    type: 'bass',
    name: 'Bass Swap',
    about: 'For two songs in step: both play, and the bass changes hands on the beat, like a DJ does it',
    mix: 'bass',
  },
  {
    type: 'filter',
    name: 'Filter Sweep',
    about: 'For two songs in step: the first thins out while the next opens up',
    mix: 'filter',
  },
  {
    type: 'echo',
    name: 'Echo Out',
    about: 'The first song stops on the beat and echoes away as the next one starts. For very different tempos',
    mix: 'echo',
  },
];
const SOUND_TRANSITION_BY_TYPE = new Map(SOUND_TRANSITIONS.map((t) => [t.type, t]));
// The ones a transition can be; Smart Blend settles on one of them.
const SOUND_STYLES = SOUND_TRANSITIONS.filter((t) => t.type !== 'smart').map((t) => [t.type, t.name]);
const SHORTEST_BLEND = 4; // seconds a crossfade gets at least when it is made a blend

const soundStyleOf = (c) => (c.tinKind === 'beat' ? blendMixOf(c) || 'smooth' : 'dissolve');

// Changes the way the sound before clip c turns into it, where they are now.
function setSoundStyle(c, style) {
  const { mix } = SOUND_TRANSITION_BY_TYPE.get(style);
  const was = soundStyleOf(c);
  c.tinKind = mix ? 'beat' : 'dissolve';
  if (mix) c.tinMix = mix;
  else delete c.tinMix;
  if (mix && was === 'dissolve') c.tin = Math.max(c.tin, SHORTEST_BLEND);
  if (mix === 'echo') c.tinAt = 0;
  else if (was === 'echo') c.tinAt = 50;
}
