//! Sound effects for loudness and sides: Volume, Pan and Quiet Gaps.

use super::samples::scale;
use super::{db_gain, frames_mut, peak_of, At, Effect, Params, RATE};
use std::f64::consts::FRAC_PI_2;

#[derive(Clone)]
pub struct Volume;

impl Effect for Volume {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let g = db_gain(p.num("level"));
        s.iter_mut().for_each(|x| scale(x, g));
    }
}

#[derive(Clone)]
pub struct Pan;

impl Effect for Pan {
    /// The near side stays put, the far side drops away.
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let x = p.num("pos") / 100.0;
        let far = (x * FRAC_PI_2).cos();
        let [left, right] = [if x > 0.0 { far } else { 1.0 }, if x < 0.0 { far } else { 1.0 }];
        for [l, r] in frames_mut(s) {
            scale(l, left);
            scale(r, right);
        }
    }
}

/// Seconds the gate stays open after the last loud moment.
const HOLD: f64 = 0.08 * RATE;

#[derive(Clone)]
pub struct Gate {
    g: f64,
    /// Samples until it closes.
    left: f64,
}

impl Default for Gate {
    fn default() -> Self {
        Gate { g: 1.0, left: HOLD }
    }
}

impl Effect for Gate {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let open = db_gain(p.num("threshold"));
        let rise = (-1.0 / (0.003 * RATE)).exp();
        let fall = (-1.0 / (p.num("release") / 1000.0 * RATE)).exp();
        for q in frames_mut(s) {
            let peak = peak_of(q);
            self.left = if peak >= open { HOLD } else { self.left - 1.0 };
            let want = if self.left > 0.0 { 1.0 } else { 0.0 };
            self.g = want + (self.g - want) * if want > self.g { rise } else { fall };
            q.iter_mut().for_each(|x| scale(x, self.g));
        }
        self.left = self.left.max(0.0);
    }
}
