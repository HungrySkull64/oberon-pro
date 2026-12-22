//! Wave Cut Pro engine core.
//!
//! Plain Rust with no Node or UI ties, so it can be tested on its own and shared
//! by Wave Cut Pro and Driftwave. `wavecut-node` exposes it to the Electron app.
//!
//! - `time`: tick-based timeline time and frame rates
//! - `probe`: what a media file holds (size, frame rate, length, audio)
//! - `ffmpeg`: running the FFmpeg program
//! - `player`: decoding a clip for playback and exact frames for scrubbing
//! - `export`: writing the finished video
//! - `beats`: a song's tempo and where its beats fall
//! - `strip`: small pictures of a clip, to follow a moving playhead
//! - `waveform`: loudness over time, for drawing sound on the timeline

pub mod beats;
pub mod export;
pub mod ffmpeg;
pub mod player;
pub mod probe;
pub mod strip;
pub mod time;
pub mod waveform;

/// The engine's version, from Cargo.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
