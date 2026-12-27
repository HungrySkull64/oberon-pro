//! Moving a pitch up or down without changing speed, and noise: parts that several
//! effects share.

use super::line::Line;
use std::f64::consts::PI;

/// Two readers run through a short stretch of a delay line at the new speed, each silent
/// as it jumps back to the start.
#[derive(Clone, Default)]
pub struct Shifter {
    /// How far through the stretch the first of them is, 0 to 1.
    at: f64,
}

impl Shifter {
    pub fn from(at: f64) -> Self {
        Shifter { at }
    }

    /// Moves on by one sample. `speed` is speed_of() the shift.
    pub fn step(&mut self, speed: f64) {
        let next = self.at + speed;
        self.at = next - next.floor();
    }

    /// What is heard on side `ch`. `size` is the length of the stretch, in samples.
    pub fn read(&self, line: &Line, ch: usize, size: f64) -> f64 {
        let at = self.at;
        let other = if at < 0.5 { at + 0.5 } else { at - 0.5 };
        let loud = (PI * at).sin().powi(2);
        line.read(ch, 1.0 + at * size) * loud + line.read(ch, 1.0 + other * size) * (1.0 - loud)
    }
}

/// How far a shifter's readers move with each sample, for a shift in semitones.
pub fn speed_of(shift: f64, size: f64) -> f64 {
    (1.0 - 2f64.powf(shift / 12.0)) / size
}

/// Random from -1 to 1, but the same for the same moment, so the export sounds like the
/// preview.
pub fn noise_at(n: i64, seed: u32) -> f64 {
    let x = (n as u32 ^ (seed + 1).wrapping_mul(0x9e37_79b1)).wrapping_mul(0x85eb_ca6b);
    let x = (x ^ (x >> 13)).wrapping_mul(0xc2b2_ae35);
    f64::from(x ^ (x >> 16)) / 2_147_483_648.0 - 1.0
}
