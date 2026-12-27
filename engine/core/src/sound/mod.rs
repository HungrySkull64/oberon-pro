//! Sound effects, and sound at another speed. Each effect changes interleaved stereo sound
//! in place and remembers what it needs between pieces, so pieces must arrive in order.
//!
//! To add one: a struct that is an `Effect`, in the file of its group, and a line in
//! `new_effect`. It has to be `Clone`: playing goes back to a piece by way of a copy.
//!
//! - `chain`: the effects on one sound, alive from piece to piece
//! - `params`: the values its controls have
//! - `filter`, `line`: a filter and a delay line, which most effects are made of
//! - `spectrum`: sound taken apart into its pitches and put together again
//! - `clean`: takes noise, wind and a room's echo out of those
//! - `mend`: rebuilds short damaged stretches
//! - `check`: hears what is wrong with a recording
//! - `samples`, `pitch`, `reverb`: other parts that several effects share
//! - `loudness`: how loud something sounds to people
//! - `stretch`: plays sound faster or slower at its own pitch; not an effect
//! - the others: the effects, by group

pub mod chain;
pub mod check;
mod clean;
pub mod filter;
mod filters;
mod level;
pub mod line;
pub mod loudness;
mod mend;
mod motion;
mod originals;
pub mod params;
mod pitch;
mod repair;
mod rescue;
mod reverb;
mod rhythm;
mod samples;
mod space;
pub mod spectrum;
mod spots;
pub mod stretch;
mod synth;
mod tone;
mod voice;
mod volume;

use chain::Copied;
pub use params::{Params, Values};

/// Sample frames in a second, everywhere.
pub const RATE: f64 = 48000.0;

pub trait Effect {
    /// Changes `s`, stereo sound with left and right by turns.
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At);
    /// Bytes it remembers, for those with seconds of sound: JavaScript has to know when
    /// much memory waits to be let go.
    fn weight(&self) -> usize {
        0
    }
}

/// The effect called `kind` in the app's list, if the engine has it.
pub fn new_effect(kind: &str) -> Option<Box<dyn Copied>> {
    Some(match kind {
        "air" => Box::new(tone::Air::default()),
        "backwards" => Box::new(rhythm::Backwards::default()),
        "bass" => Box::new(tone::Bass::default()),
        "bounce" => Box::new(space::Bounce::default()),
        "chop" => Box::new(rhythm::Chop::default()),
        "chorus" => Box::new(motion::Chorus::default()),
        "clicks" => Box::new(repair::Clicks::default()),
        "crush" => Box::new(tone::Crush::default()),
        "cut" => Box::new(filters::Cut::default()),
        "deess" => Box::new(level::SoftS::default()),
        "denoise" => Box::new(repair::Denoise::default()),
        "drive" => Box::new(tone::Drive),
        "dry" => Box::new(repair::Dry::default()),
        "echo" => Box::new(space::Echo::default()),
        "eq" => Box::new(filters::Tone::default()),
        "equalizer" => Box::new(filters::Equalizer::default()),
        "even" => Box::new(rescue::Even::default()),
        "gate" => Box::new(volume::Gate::default()),
        "harmony" => Box::new(voice::Harmony::default()),
        "hum" => Box::new(repair::Hum::default()),
        "leveler" => Box::new(level::Leveler::default()),
        "limiter" => Box::new(level::Limiter::default()),
        "middle" => Box::new(voice::Middle::default()),
        "nextroom" => Box::new(space::NextRoom::default()),
        "orbit" => Box::new(motion::Orbit::default()),
        "pan" => Box::new(volume::Pan),
        "phaser" => Box::new(motion::Phaser::default()),
        "phone" => Box::new(voice::Phone::default()),
        "pitch" => Box::new(voice::Pitch::default()),
        "polish" => Box::new(rescue::Polish::default()),
        "pump" => Box::new(rhythm::Pump::default()),
        "rescue" => Box::new(rescue::Rescue::default()),
        "ring" => Box::new(voice::Ring::default()),
        "room" => Box::new(space::Room::default()),
        "shoreline" => Box::new(originals::Shoreline::default()),
        "siren" => Box::new(originals::Siren::default()),
        "speaker" => Box::new(voice::Speaker::default()),
        "spots" => Box::new(spots::Spots::default()),
        "stutter" => Box::new(rhythm::Stutter::default()),
        "submerge" => Box::new(originals::Submerge::default()),
        "sweep" => Box::new(filters::Sweep::default()),
        "synthvoice" => Box::new(synth::VoiceSynth::default()),
        "talk" => Box::new(voice::Talk::default()),
        "tapestop" => Box::new(rhythm::TapeStop::default()),
        "tide" => Box::new(originals::Tide),
        "tremble" => Box::new(motion::Tremble),
        "unclip" => Box::new(repair::Unclip::default()),
        "vinyl" => Box::new(tone::Vinyl::default()),
        "volume" => Box::new(volume::Volume),
        "wah" => Box::new(motion::Wah::default()),
        "whirlpool" => Box::new(originals::Whirlpool::default()),
        "width" => Box::new(space::Width),
        "wind" => Box::new(repair::Wind::default()),
        "wobble" => Box::new(motion::Wobble::default()),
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
