//! Wave Cut Pro engine core.
//!
//! Plain Rust with no Node or UI ties, so it can be tested on its own and shared
//! by Wave Cut Pro and Driftwave. The playback, timeline and export code lands
//! here in the next steps; `wavecut-node` exposes it to the Electron app.

pub mod time;

/// The engine's version, from Cargo.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
