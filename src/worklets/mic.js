'use strict';
// Runs beside the window, on the sound card's own time, so no moment of a
// recording is missed however busy the window is. Sends the microphone's sound
// in pieces: { at: AudioContext time of the first sample, s: samples }.
/* global AudioWorkletProcessor, registerProcessor, currentTime */
const MIC_PIECE = 2048;

class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.start(0);
  }

  start(at) {
    this.at = at;
    this.s = new Float32Array(MIC_PIECE);
    this.n = 0;
  }

  process([input]) {
    const [s] = input;
    if (!s) return true;
    if (!this.n) this.at = currentTime;
    this.s.set(s, this.n);
    this.n += s.length;
    if (this.n >= MIC_PIECE) {
      this.port.postMessage({ at: this.at, s: this.s }, [this.s.buffer]);
      this.start(0);
    }
    return true;
  }
}
registerProcessor('mic', Mic);
