//! Mixing the edit's sound on a thread of its own, so that a busy window can't hold it up and
//! it can't hold up the window.
//!
//! The app says what every sound does, moment by moment, in pages (`pages`): each is about
//! `PAGE` sample frames of one clip, track or edit. This does the work on the samples:
//!
//! - `mixer`: the thread, which makes one piece after the other and can go back
//! - `desk`: an edit's sound: its tracks added up, through the effects of the whole mix
//! - `strip`: one track: its clips added up, through its effects, and making way for others
//! - `voice`: one clip: its file at the clip's speed, its effects, its transitions
//! - `bent`: a clip that is stretched to its speed
//! - `duck`: a track that makes way for another
//! - `blend`: what mixing one song into the next does to its sound
//! - `through`: effects that hear ahead, kept in step
//! - `source`, `back`: reading a file or a placed sequence, forwards or from last to first
//!
//! Whatever is remembered from piece to piece is in structs that are `Clone`: a copy of the
//! desk is the way back to that moment.

mod back;
mod bent;
mod blend;
pub mod desk;
mod duck;
pub mod mixer;
pub mod pages;
mod source;
mod strip;
mod through;
mod voice;

/// Sample frames in a page, and in each piece of the mix: 0.24 s. The app knows the same number
/// (src/app/mixer/pages.js). It is whole in stretched pieces, blocks of keyframes, steps of
/// fades and of ducking.
pub const PAGE: usize = 11520;

#[cfg(test)]
mod tests;
