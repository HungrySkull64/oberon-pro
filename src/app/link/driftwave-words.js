'use strict';
// What the Driftwave button and its menu say, from the link's status
// ({ on, connected, playing }, see src/main/driftwave-link.js). No page elements here.

function driftwaveHeading({ connected, playing }) {
  if (!connected) return 'Looking for Driftwave…';
  if (playing.path) return `Driftwave has ${playing.name}`;
  return playing.link ? 'Driftwave is playing from the web' : 'Nothing is open in Driftwave';
}

// How to get going, while there is nothing to bring in. '' when there is.
function driftwaveHelp({ connected, playing }) {
  if (!connected) return 'Open Driftwave and turn on Editor link in ⚙ › App';
  if (playing.path) return '';
  return playing.link ? 'Only files on this computer can be edited' : 'Play a file there, or right-click a clip here';
}

// Can this media item be played in Driftwave now? It takes files with video or sound.
const canPlayThere = (status, m) =>
  status.connected && !!m && ['video', 'audio'].includes(m.kind) && !m.missing && !m.error;
