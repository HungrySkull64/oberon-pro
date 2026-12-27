//! One standard two-pole filter (RBJ audio cookbook), and running sound through it.

use super::keep::{Keep, Kept};
use super::{frames_mut, RATE};
use std::f64::consts::PI;

#[derive(Clone, Copy, PartialEq)]
pub enum Kind {
    LowPass,
    HighPass,
    BandPass,
    Peak,
    LowShelf,
    HighShelf,
}

/// The filter itself: how much of what goes in and of what came out goes into the next sample.
#[derive(Clone, Copy)]
pub struct Shape {
    pub b0: f64,
    pub b1: f64,
    pub b2: f64,
    pub a1: f64,
    pub a2: f64,
}

/// At `freq` Hz, `q` narrow, `db` up or down (for a peak or a shelf).
pub fn shape(kind: Kind, freq: f64, q: f64, db: f64) -> Shape {
    let w = 2.0 * PI * freq.min(RATE * 0.49) / RATE;
    let cos = w.cos();
    let alpha = w.sin() / (2.0 * q);
    let a = 10f64.powf(db / 40.0);
    let pass = [1.0 + alpha, -2.0 * cos, 1.0 - alpha];
    let ([b0, b1, b2], [a0, a1, a2]) = match kind {
        Kind::LowPass => ([(1.0 - cos) / 2.0, 1.0 - cos, (1.0 - cos) / 2.0], pass),
        Kind::HighPass => ([(1.0 + cos) / 2.0, -(1.0 + cos), (1.0 + cos) / 2.0], pass),
        Kind::BandPass => ([alpha, 0.0, -alpha], pass),
        Kind::Peak => ([1.0 + alpha * a, -2.0 * cos, 1.0 - alpha * a], [1.0 + alpha / a, -2.0 * cos, 1.0 - alpha / a]),
        Kind::LowShelf | Kind::HighShelf => {
            let s = if kind == Kind::LowShelf { 1.0 } else { -1.0 };
            let r = 2.0 * a.sqrt() * alpha;
            let (up, down) = (a + 1.0, a - 1.0);
            (
                [a * (up - s * down * cos + r), s * 2.0 * a * (down - s * up * cos), a * (up - s * down * cos - r)],
                [up + s * down * cos + r, -s * 2.0 * (down + s * up * cos), up + s * down * cos - r],
            )
        }
    };
    Shape { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 }
}

/// What a filter remembers of the sound so far: two numbers, each for both ears.
#[derive(Clone, Copy, Default)]
pub struct Filter([[f64; 2]; 2]);

impl Filter {
    pub fn run(&mut self, s: &mut [f32], f: &Shape) {
        // The ears go side by side: the computer does both at once.
        let [mut z1, mut z2] = self.0;
        for q in frames_mut(s) {
            let x = q.map(f64::from);
            let y = [f.b0 * x[0] + z1[0], f.b0 * x[1] + z1[1]];
            z1 = [f.b1 * x[0] - f.a1 * y[0] + z2[0], f.b1 * x[1] - f.a1 * y[1] + z2[1]];
            z2 = [f.b2 * x[0] - f.a2 * y[0], f.b2 * x[1] - f.a2 * y[1]];
            *q = y.map(|y| y as f32);
        }
        self.0 = [z1, z2];
    }
}

impl Kept for Filter {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.0);
    }
}
