'use strict';
// Lists the packaged app's files for the wizard, as the NSIS macros that install
// and remove them. Removing goes by this list, never by "everything in the folder".
const fs = require('fs');
const path = require('path');

// In NSIS a $ starts a variable.
const quoted = (text) => `"${text.replace(/\$/g, '$$$$')}"`;

// How long the longest path inside the app is. Windows stops at 259 in all.
function longestPath(folder) {
  const all = fs.readdirSync(folder, { recursive: true });
  return Math.max(...all.map((f) => f.length)) + 1; // and the \ before it
}

function appFiles(folder) {
  const top = fs.readdirSync(folder, { withFileTypes: true });
  const remove = top.map((entry) => {
    const inFolder = quoted(`$INSTDIR\\${entry.name}`).replace('$$INSTDIR', '$INSTDIR');
    return entry.isDirectory() ? `  RMDir /r ${inFolder}` : `  Delete ${inFolder}`;
  });
  return [
    `!define LONGEST_FILE ${longestPath(folder)}`,
    '!macro installAppFiles',
    `  File /r ${quoted(path.join(folder, '*.*'))}`,
    '!macroend',
    '!macro removeAppFiles',
    ...remove,
    '!macroend',
    '',
  ].join('\n');
}

module.exports = { appFiles };
