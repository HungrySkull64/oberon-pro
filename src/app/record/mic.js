'use strict';
// The microphone: finding one, opening it and passing its sound on. It is only
// open while the voice bar is (bar.js).

const MIC_TROUBLE = {
  NotFoundError: 'No microphone found. Plug one in and try again',
  NotAllowedError: 'The microphone is blocked. Allow it for desktop apps in your computer’s privacy settings',
  NotReadableError: 'Another app is using the microphone. Close it there and try again',
};
MIC_TROUBLE.OverconstrainedError = MIC_TROUBLE.NotFoundError;
const micTrouble = (e) => MIC_TROUBLE[e.name] || `The microphone did not start: ${errorText(e)}`;

let micModule = null; // loads once, and again if that failed

// Opens a microphone ('' for the usual one). onSound gets each piece: { at, s }, `at`
// being when it was said, in AudioContext time. onLost: it was unplugged.
async function openMic(id, onSound, onLost) {
  if (!(await wc.micAllowed())) throw new DOMException('', 'NotAllowedError');
  const ctx = await audioOut();
  micModule ||= ctx.audioWorklet.addModule('worklets/mic.js').catch((e) => {
    micModule = null;
    throw e;
  });
  await micModule;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...(id && { deviceId: { exact: id } }),
      channelCount: { ideal: 1 },
      // As it is: these would thin the voice out. Effects can clean it up later.
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  const [track] = stream.getAudioTracks();
  const late = track.getSettings().latency || 0;
  const from = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
  node.port.onmessage = ({ data }) => onSound({ at: data.at - late, s: data.s });
  track.onended = onLost;
  from.connect(node);
  return {
    id: track.getSettings().deviceId,
    close() {
      node.port.onmessage = null;
      track.onended = null;
      track.stop();
      from.disconnect();
    },
  };
}

// The microphones there are: { id: name }. Names are known once one was allowed.
async function micNames() {
  const all = await navigator.mediaDevices.enumerateDevices();
  const mics = all.filter((d) => d.kind === 'audioinput');
  return Object.fromEntries(mics.map((d, i) => [d.deviceId, d.label || `Microphone ${i + 1}`]));
}
