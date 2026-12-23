'use strict';
// Reading a video's pictures with FFmpeg from frame `first` on, numbered as the engine does
// (read_from in engine/core/src/player.rs). Phones and screen recorders don't space frames
// evenly: this way a number is the same picture wherever reading starts.

const READ_BEFORE = 3; // frames, as in the engine

// `rate` is [frames, seconds]. Gives the time for -ss, and the filter that goes first. The
// output needs -fps_mode passthrough.
function readFrom(first, rate) {
  const early = Math.min(first, READ_BEFORE);
  return {
    time: (((first - early) * rate[1]) / rate[0]).toFixed(6),
    filter: `fps=fps=${rate.join('/')}:start_time=0:round=near,trim=start_frame=${early}`,
  };
}

module.exports = { readFrom };
