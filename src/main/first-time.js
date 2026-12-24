'use strict';
// Whether this is the first time ever that this person opens the app, on this
// computer. No Electron here, so it can be tested on its own.
const fs = require('fs');
const path = require('path');

const NOTE = 'opened-before.json';
// Versions up to 1.1.0 left no note, but the window's own storage was there from
// their first start on.
const OLDER_SIGN = 'Local Storage';

// Ask once, before the window opens. From then on the answer for `settings`, the
// folder with the app's settings, is no.
function isFirstTime(settings) {
  const before = [NOTE, OLDER_SIGN].some((name) => fs.existsSync(path.join(settings, name)));
  try {
    fs.mkdirSync(settings, { recursive: true });
    fs.writeFileSync(path.join(settings, NOTE), '{}\n');
  } catch {
    // Without the note, the window's storage says it next time.
  }
  return !before;
}

module.exports = { isFirstTime };
