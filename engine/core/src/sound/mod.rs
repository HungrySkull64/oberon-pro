//! Sound effects, and sound at another speed. Each effect changes interleaved stereo sound
//! in place and remembers what it needs between pieces, so pieces must arrive in order.
//!
//! To add one: a struct that is an `Effect`, in the file of its group, and a line in
//! `new_effect`. What it remembers goes back to the caller after every piece and comes along
//! with the next (`keep`), so that playing can go back to any piece.
//!
//! - `keep`: an effect's memory as bytes, and back
//! - `params`: the values its controls have
//! - `filter`, `line`: a filter and a delay line, which most effects are made of
//! - `spectrum`: sound taken apart into its pitches and put together again
//! - `clean`: takes noise, wind and a room's echo out of those
//! - `mend`: rebuilds short damaged stretches
//! - `check`: hears what is wrong with a recording
//! - `level`, `repair`, `rescue`, `spots`: the effects
//! - `stretch`: plays sound faster or slower at its own pitch; not an effect

pub mod check;
mod clean;
pub mod filter;
pub mod keep;
mod level;
pub mod line;
mod mend;
pub mod params;
mod repair;
mod rescue;
pub mod spectrum;
mod spots;
pub mod stretch;

use keep::Keep;
pub use params::{Params, Values};

/// Sample frames in a second, everywhere.
pub const RATE: f64 = 48000.0;

pub trait Effect {
    /// Changes `s`, stereo sound with left and right by turns.
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At);
    /// Everything it remembers, one field after the other: saves them or gets them back.
    fn keep(&mut self, k: &mut Keep);
}

/// The effect called `kind` in the app's list, if the engine has it.
pub fn new_effect(kind: &str) -> Option<Box<dyn Effect>> {
    Some(match kind {
        "clicks" => Box::new(repair::Clicks::default()),
        "deess" => Box::new(level::SoftS::default()),
        "denoise" => Box::new(repair::Denoise::default()),
        "dry" => Box::new(repair::Dry::default()),
        "even" => Box::new(rescue::Even::default()),
        "hum" => Box::new(repair::Hum::default()),
        "leveler" => Box::new(level::Leveler::default()),
        "limiter" => Box::new(level::Limiter::default()),
        "polish" => Box::new(rescue::Polish::default()),
        "rescue" => Box::new(rescue::Rescue::default()),
        "spots" => Box::new(spots::Spots::default()),
        "unclip" => Box::new(repair::Unclip::default()),
        "wind" => Box::new(repair::Wind::default()),
        _ => return None,
    })
}

/// When and where in the recording a piece of sound is.
pub struct At<'a> {
    /// Where it starts in the clip's media, in seconds.
    pub t: f64,
    places: &'a [f64],
    first: usize,
}

/// `Step::places` has the first `PLACES_BEFORE` sample frames before the sound starts, and
/// then one for every `PLACES_STEP`.
pub const PLACES_BEFORE: usize = 1024;
pub const PLACES_STEP: usize = 64;

impl At<'_> {
    /// Where in the recording sample frame `n` is from, in seconds. Only for effects that belong
    /// to a place in it: the clip can play at any speed, or backwards.
    pub fn place(&self, n: isize) -> f64 {
        let Some(last) = self.places.len().checked_sub(2) else { return self.t + n as f64 / RATE };
        let along = (n + (self.first + PLACES_BEFORE) as isize).max(0) as f64 / PLACES_STEP as f64;
        let i = (along as usize).min(last);
        self.places[i] + (self.places[i + 1] - self.places[i]) * (along - i as f64)
    }
}

/// One effect to be put on a piece of sound.
pub struct Step {
    pub kind: String,
    /// What it remembers of the piece before; empty at the start.
    pub kept: Vec<u8>,
    pub values: Values,
    /// Where the sound that it gets starts in the clip's media, in seconds.
    pub t: f64,
    /// Sample frames that each set of values is for; 0 when there is only one.
    pub block: usize,
    /// Where in the recording it is from, for an effect that asks.
    pub places: Vec<f64>,
}

/// Puts an effect on `s`. Gives what it remembers for the next piece, or None if there is no
/// such effect here.
pub fn run_step(s: &mut [f32], step: &Step) -> Option<Vec<u8>> {
    let mut effect = new_effect(&step.kind)?;
    if !step.kept.is_empty() {
        effect.keep(&mut Keep::load(&step.kept));
    }
    let frames = s.len() / 2;
    let block = if step.block == 0 { frames.max(1) } else { step.block };
    for (i, part) in s.chunks_mut(2 * block).enumerate() {
        let first = i * block;
        let at = At { t: step.t + first as f64 / RATE, places: &step.places, first };
        effect.run(part, &step.values.at(i), &at);
    }
    let mut kept = Keep::save();
    effect.keep(&mut kept);
    Some(kept.bytes())
}

/// How many times louder `db` decibels is.
pub fn db_gain(db: f64) -> f64 {
    // The same as 10 to the power of db / 20, but quicker: some ask for every sample.
    (db * (std::f64::consts::LN_10 / 20.0)).exp()
}

/// How far a smoothed value moves each sample to cover most of a change in `ms`.
pub fn glide_over(ms: f64) -> f64 {
    1.0 - (-1000.0 / (ms * RATE)).exp()
}

/// Interleaved stereo sound as sample frames: left and right.
pub fn frames<T>(s: &[T]) -> &[[T; 2]] {
    s.as_chunks().0
}
pub fn frames_mut<T>(s: &mut [T]) -> &mut [[T; 2]] {
    s.as_chunks_mut().0
}

/// How loud the louder ear of a sample frame is.
pub fn peak_of(q: &[f32; 2]) -> f64 {
    q[0].abs().max(q[1].abs()) as f64
}

#[cfg(test)]
mod tests;
