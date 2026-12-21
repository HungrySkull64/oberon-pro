'use strict';
// The export's sound: every clip mixed, in order, to a temporary file.
const RENDER_SOUND_CHUNK = AUDIO_RATE / 2; // sample frames mixed at a time

// One clip's sound, read in order from timeline sample `at`.
function openClipSound(c, from) {
  const start = Math.max(from, visibleFrom(c), c.start - c.in);
  const player = makePlayer(c.m, { w: 2, h: 2 }, { video: false });
  player.start(c.in + (start - c.start));
  return {
    c,
    player,
    at: Math.round((start - from) * AUDIO_RATE),
    end: Math.round((visibleTo(c) - from) * AUDIO_RATE),
    left: null,
    state: {},
  };
}

// Adds the clip's sound to `mix`, which starts at timeline sample `base`.
async function addClipSound(s, mix, base, from, job) {
  const until = Math.min(s.end, base + mix.length / 2);
  while (s.at < until) {
    if (!s.left) {
      let got = null;
      await waitFor(
        () => {
          got = s.player.readAudio(AUDIO_RATE / 2);
          return got.length || s.player.ended();
        },
        s.c.m,
        job,
      );
      if (!got.length) {
        s.at = s.end;
        return;
      } // the file's sound ends before the clip does
      s.left = got;
    }
    const frames = Math.min(s.left.length / 2, until - s.at);
    const part = s.left.subarray(0, frames * 2);
    mixClipSound(s.c, part, frames, from + s.at / AUDIO_RATE, s.state);
    const off = (s.at - base) * 2;
    for (let i = 0; i < part.length; i++) mix[off + i] += part[i];
    s.left = s.left.length > part.length ? s.left.subarray(part.length) : null;
    s.at += frames;
  }
}

async function renderSound(clips, from, samples, file, job) {
  const out = wc.createSoundFile(file);
  const open = new Map();
  try {
    for (let base = 0; base < samples; base += RENDER_SOUND_CHUNK) {
      const mix = new Float32Array(Math.min(RENDER_SOUND_CHUNK, samples - base) * 2);
      const a = from + base / AUDIO_RATE;
      const b = a + mix.length / 2 / AUDIO_RATE;
      for (const c of clips) {
        if (visibleFrom(c) >= b || visibleTo(c) <= a) continue;
        if (!open.has(c.id)) open.set(c.id, openClipSound(c, from));
        await addClipSound(open.get(c.id), mix, base, from, job);
      }
      for (const [id, s] of open)
        if (s.at >= s.end) {
          s.player.stop();
          open.delete(id);
        }
      for (let i = 0; i < mix.length; i++) mix[i] = Math.max(-1, Math.min(1, mix[i]));
      out.write(mix);
      job.progress(base / samples, 'Mixing sound');
      if (base % (RENDER_SOUND_CHUNK * 8) === 0) await pause(0); // let the window breathe
      if (job.stopped) throw new ExportStopped();
    }
  } finally {
    for (const s of open.values()) s.player.stop();
    out.close();
  }
}
