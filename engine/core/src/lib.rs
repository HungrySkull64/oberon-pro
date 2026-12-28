//! Oberon Pro engine core.
//!
//! Plain Rust with no Node or UI ties, so it can be tested on its own and shared
//! by Oberon Pro and Driftwave. `oberon-node` exposes it to the Electron app.
//!
//! - `time`: tick-based timeline time and frame rates
//! - `probe`: what a media file holds (size, frame rate, length, audio)
//! - `ffmpeg`: running the FFmpeg program
//! - `player`: decoding a clip for playback and exact frames for scrubbing
//! - `export`: writing the finished video
//! - `encoders`, `trial`: the graphics card's encoder, and checking that it works
//! - `beats`: a song's tempo and where its beats fall
//! - `between`: the pictures between two frames, for smooth slow motion
//! - `filmed_at`: taking where it was filmed out of copies of videos and photos
//! - `motion`: how the camera moved, for steadying shaky footage
//! - `steady`: the way the camera should have gone, and how to move each picture to get there
//! - `grade`: balancing the colors of a clip, or matching them to another
//! - `line_up`: how far recordings of the same moment are out of step
//! - `outlines`: the packed outlines of a followed subject, and where it is in each frame
//! - `look`: reading looks from other software (.cube files)
//! - `sound`: sound effects, playing at another speed, and hearing what is wrong with a recording
//! - `strip`: small pictures of a clip, to follow a moving playhead
//! - `talk`: who is talking when, in recordings of the same moment
//! - `waveform`: loudness over time, for drawing sound on the timeline

pub mod beats;
pub mod between;
pub mod deep;
pub mod encoders;
pub mod exact;
pub mod export;
pub mod ffmpeg;
pub mod filmed_at;
pub mod grade;
pub mod line_up;
pub mod look;
pub mod mix;
pub mod motion;
pub mod outlines;
pub mod player;
pub mod probe;
pub mod sound;
pub mod steady;
pub mod strip;
pub mod talk;
pub mod time;
pub mod trial;
pub mod waveform;

/// The engine's version, from Cargo.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
