'use strict';
// What walkthrough.js does in the app, in order: [name, action]. Each step
// starts from where the last one ended. Places on the timeline are written
// [track, seconds]. A step that returns a file has it checked as an export.
module.exports = [
  ...require('./media'),
  ...require('./timeline'),
  ...require('./effects'),
  ...require('./window'),
  ...require('./output'),
  ...require('./tracks'),
  ...require('./clip-menu'),
  ...require('./drop-and-cut'),
  ...require('./ruler-pin'),
  ...require('./short-clips'),
  ...require('./sound'),
  ...require('./speed'),
  ...require('./voice'),
  ...require('./touchup'),
  ...require('./settings'),
  ...require('./shapes'),
  ...require('./captions'),
  ...require('./project'),
  ...require('./color'),
  ...require('./subject'),
  ...require('./light-copies'),
  ...require('./locked'),
  ...require('./driftwave'),
  ...require('./scrub-sound'),
  ...require('./pace'),
  ...require('./dropdown'),
  ...require('./sequences'),
  ...require('./comfort'),
];
