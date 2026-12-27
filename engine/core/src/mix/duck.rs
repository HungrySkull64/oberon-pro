//! Ducking: a track makes way while another one has something to say, such as music under a
//! voice.

use crate::sound::{db_gain, frames_mut, RATE};

const STEP: usize = 240; // sample frames (5 ms) the loudness is looked at together
const LOUD: f64 = 0.01; // -40 dB: quieter than this is taken for a pause
const HOLD: f64 = 0.35; // seconds of quiet before it comes back up: words have gaps
const DOWN: f64 = 60.0; // ms to go down

/// How far down a track is, and how many seconds the other one has been quiet.
#[derive(Clone)]
pub struct Ducking {
    db: f64,
    quiet: f64,
}

impl Default for Ducking {
    fn default() -> Self {
        Ducking { db: 0.0, quiet: HOLD }
    }
}

impl Ducking {
    /// Turns `s` down by `by` dB where `key`, the other track's sound at the same time, is loud.
    /// It takes `back` ms to come up again.
    pub fn run(&mut self, s: &mut [f32], key: &[f32], by: f64, back: f64) {
        let glide = |ms: f64| 1.0 - (-1000.0 * STEP as f64 / (ms * RATE)).exp();
        for (s, key) in s.chunks_mut(2 * STEP).zip(key.chunks(2 * STEP)) {
            let peak = key.iter().fold(0f32, |most, x| most.max(x.abs()));
            self.quiet = if peak as f64 > LOUD { 0.0 } else { self.quiet + STEP as f64 / RATE };
            let want = if self.quiet < HOLD { by } else { 0.0 };
            let was = self.db;
            self.db += (want - was) * glide(if want > was { DOWN } else { back });
            let (a, b) = (db_gain(-was), db_gain(-self.db));
            for (i, q) in frames_mut(s).iter_mut().enumerate() {
                let g = a + (b - a) * i as f64 / STEP as f64;
                *q = q.map(|v| (v as f64 * g) as f32);
            }
        }
    }
}
