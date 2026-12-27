'use strict';
// The export's sound: the whole mix (mixer/desk.js), in order, to a temporary file.
const RENDER_SOUND_CHUNK = AUDIO_RATE / 2; // sample frames read at a time, at most
const RENDER_AHEAD = 16; // pieces of the mix that are made while the window does something else

// Reads `frames` of the edit's sound from timeline time `from`, waiting for every file,
// and hands it to `use` piece by piece.
async function readMix(from, frames, job, use) {
  const edit = mixedEdit(from, { ahead: RENDER_AHEAD });
  const file = {
    get name() {
      return edit.waitingFor?.name || 'A file';
    },
  };
  let done = 0;
  let pieces = 0;
  try {
    while (done < frames) {
      let s = null;
      const read = () => (s = edit.readAudio(2 * Math.min(RENDER_SOUND_CHUNK, frames - done))).length > 0;
      if (!read()) await waitFor(read, file, job);
      s = s.subarray(0, 2 * (frames - done));
      use(s);
      done += s.length / 2;
      job.progress(done / frames, 'Mixing sound');
      if (++pieces % 8 === 0) await pause(0); // let the window breathe
      if (job.stopped) throw new ExportStopped();
    }
  } finally {
    edit.stop();
  }
}

async function renderSound(from, samples, file, job) {
  const out = ob.createSoundFile(file);
  try {
    await readMix(from, samples, job, (s) => out.write(s.map((x) => Math.max(-1, Math.min(1, x)))));
  } finally {
    out.close();
  }
}
