'use strict';
// How the Sound tab is sorted: by what someone wants to do. Every sound effect
// stands in one place here (test/effects.test.js), in the order shown.
const SOUND_GROUPS = [
  ['Fix a recording', ['rescue', 'denoise', 'wind', 'dry', 'hum', 'clicks', 'spots', 'unclip', 'gate', 'deess']],
  ['Make it sound better', ['polish', 'even', 'leveler', 'limiter', 'equalizer', 'eq', 'air', 'bass']],
  ['Volume & sides', ['volume', 'pan', 'width', 'middle']],
  ['Rooms & echoes', ['room', 'echo', 'bounce', 'nextroom']],
  ['Change a voice', ['pitch', 'harmony', 'ring', 'synthvoice', 'talk']],
  ['Phones, radios & old gear', ['phone', 'speaker', 'vinyl', 'drive', 'crush', 'cut']],
  ['Movement', ['sweep', 'wah', 'chorus', 'phaser', 'tremble', 'wobble', 'orbit']],
  ['On the beat', ['pump', 'chop', 'stutter', 'backwards', 'tapestop']],
  ['WaveCut Originals', ['submerge', 'tide', 'whirlpool', 'siren', 'shoreline']],
];
const SOUND_PLACE = new Map(
  SOUND_GROUPS.flatMap(([group, types]) => types.map((type) => [type, group])).map(([type, group], i) => [
    type,
    { group, i },
  ]),
);
