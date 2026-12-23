'use strict';
// The list of picture transitions. Each is in one of the files in transitions/, as
//   { type, name, about, params, pass, dirs, plain(settings) }
// params: its controls (params.js). pass: its shader (transitions/parts.js).
// dirs: it can go in four directions. plain: whether it needs no shader as it is set.
// To add one: an entry there, and ready-made settings in looks/transitions.js.

const TRANSITION_GROUPS = [
  ['Fades and light', FADE_TRANSITIONS],
  ['WaveCut Originals', ORIGINAL_TRANSITIONS],
  ['Moves', [...CAMERA_TRANSITIONS, ...LOOSE_TRANSITIONS]],
  ['Shapes and wipes', WIPE_TRANSITIONS],
  ['Patterns', PATTERN_TRANSITIONS],
  ['Depth', DEPTH_TRANSITIONS],
  ['Bends and blurs', BEND_TRANSITIONS],
];
const TRANSITIONS = TRANSITION_GROUPS.flatMap(([group, list]) => list.map((t) => ({ ...t, group })));
const TRANSITION_BY_TYPE = new Map(TRANSITIONS.map((t) => [t.type, t]));
const DIRECTIONS = [
  ['left', 'Left'],
  ['right', 'Right'],
  ['up', 'Up'],
  ['down', 'Down'],
];
