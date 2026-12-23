'use strict';
// The window's one sound output: when things are heard, and queueing sound ahead.
const AUDIO_RATE = 48000;
const AUDIO_AHEAD = 0.5; // seconds of sound queued ahead of the speakers

// One shared sound output for the whole window.
let audioCtx = null;
let outNode = null;

async function audioOut() {
  if (!audioCtx) audioCtx = new AudioContext({ sampleRate: AUDIO_RATE, latencyHint: 'interactive' });
  if (audioCtx.state !== 'running') await audioCtx.resume();
  return audioCtx;
}

// Where all sound goes on its way to the speakers.
function soundOut() {
  if (!outNode) {
    outNode = audioCtx.createGain();
    outNode.connect(audioCtx.destination);
  }
  return outNode;
}

// What the speakers are playing right now, in AudioContext time.
function heardTime() {
  return audioCtx.currentTime - (audioCtx.outputLatency || 0) - (audioCtx.baseLatency || 0);
}

// Schedules interleaved stereo samples to play at `when` (AudioContext time), and gives
// their source.
function scheduleSamples(samples, frames, when, gain, list) {
  const buf = audioCtx.createBuffer(2, frames, AUDIO_RATE);
  const l = buf.getChannelData(0);
  const r = buf.getChannelData(1);
  for (let i = 0; i < frames; i++) {
    l[i] = samples[2 * i];
    r[i] = samples[2 * i + 1];
  }
  const src = audioCtx.createBufferSource();
  src.buffer = buf;
  src.connect(gain || soundOut());
  src.start(when);
  src.onended = () => {
    const i = list.indexOf(src);
    if (i >= 0) list.splice(i, 1);
  };
  list.push(src);
  return src;
}

function stopSources(list) {
  for (const s of list) {
    try {
      s.stop();
    } catch {
      /* already stopped */
    }
  }
  list.length = 0;
}
