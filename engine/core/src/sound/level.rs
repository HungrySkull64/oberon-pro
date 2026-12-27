//! Effects that change how loud a sound is, moment by moment. Others use them as a step.

use super::filter::{shape, Filter, Kind, Shape};
use super::keep::{Keep, Kept};
use super::line::Line;
use super::{db_gain, frames, frames_mut, glide_over, peak_of, At, Effect, Params, RATE};

// ---------- Leveler ----------

/// Evens out loud and quiet.
#[derive(Default)]
pub struct Leveler {
    env: f64, // how many dB it is holding back right now
}

pub struct Leveling {
    pub threshold: f64,
    pub ratio: f64,
    pub attack: f64,
    pub release: f64,
    pub gain: f64,
}

impl Leveler {
    pub fn level(&mut self, s: &mut [f32], p: &Leveling) {
        let slowness = |ms: f64| (-1.0 / ((ms / 1000.0) * RATE)).exp();
        let (up, down) = (slowness(p.attack), slowness(p.release));
        let slope = 1.0 - 1.0 / p.ratio;
        let makeup = db_gain(p.gain);
        for q in frames_mut(s) {
            let peak = peak_of(q);
            let over = if peak > 1e-6 { (20.0 * peak.log10() - p.threshold).max(0.0) * slope } else { 0.0 };
            self.env = over + (self.env - over) * if over > self.env { up } else { down };
            let g = db_gain(-self.env) * makeup;
            q.iter_mut().for_each(|v| *v = (*v as f64 * g) as f32);
        }
    }
}

impl Effect for Leveler {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let [threshold, ratio, attack, release, gain] =
            ["threshold", "ratio", "attack", "release", "gain"].map(|name| p.num(name));
        self.level(s, &Leveling { threshold, ratio, attack, release, gain });
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.env);
    }
}

// ---------- Limiter ----------

/// Samples the limiter holds sound back, so the level is already down when a peak arrives.
/// The app knows it as LIMITER_DELAY (src/app/fx/effects/sound-rescue.js).
pub const LIMITER_WAIT: usize = 96;

/// As loud as you like without ever clipping.
pub struct Limiter {
    line: Line,
    g: f64,
    want: f64,
    hold: usize,
}

impl Default for Limiter {
    fn default() -> Self {
        Limiter { line: Line::new(LIMITER_WAIT + 1), g: 1.0, want: 1.0, hold: 0 }
    }
}

impl Limiter {
    /// `boost` and `top` in dB, `release` in ms.
    pub fn limit(&mut self, s: &mut [f32], boost: f64, top: f64, release: f64) {
        let (boost, top) = (db_gain(boost), db_gain(top));
        let (fall, rise) = (glide_over(0.5), glide_over(release));
        for q in frames_mut(s) {
            let [l, r] = [q[0] as f64 * boost, q[1] as f64 * boost];
            self.line.write(l, r);
            let need = (top / l.abs().max(r.abs()).max(1e-9)).min(1.0);
            if need <= self.want || self.hold == 0 {
                self.want = need;
                self.hold = LIMITER_WAIT;
            } else {
                self.hold -= 1;
            }
            self.g += (self.want - self.g) * if self.want < self.g { fall } else { rise };
            for (ch, v) in q.iter_mut().enumerate() {
                *v = (self.line.read(ch, LIMITER_WAIT as f64) * self.g).clamp(-top, top) as f32;
            }
            self.line.step();
        }
    }
}

impl Kept for Limiter {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.line);
        k.one(&mut self.g);
        k.one(&mut self.want);
        k.one(&mut self.hold);
    }
}

impl Effect for Limiter {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        self.limit(s, p.num("boost"), p.num("top"), p.num("release"));
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(self);
    }
}

// ---------- Soft S ----------

/// Tames sharp s and t sounds.
#[derive(Default)]
pub struct SoftS {
    high: Filter,
    env: f64,
}

impl SoftS {
    /// `amount` 0 to 100, `from` in dB, for what is above `freq` Hz.
    pub fn soften(&mut self, s: &mut [f32], amount: f64, from: f64, freq: f64) {
        let mut top = s.to_vec();
        let high: Shape = shape(Kind::HighPass, freq, 0.707, 0.0);
        self.high.run(&mut top, &high);
        let from = db_gain(from);
        let (up, down) = (glide_over(1.0), glide_over(60.0));
        for (q, top) in frames_mut(s).iter_mut().zip(frames(&top)) {
            let now = peak_of(top);
            self.env += (now - self.env) * if now > self.env { up } else { down };
            let cut = if self.env > from { (1.0 - from / self.env) * (amount / 100.0) } else { 0.0 };
            for (v, top) in q.iter_mut().zip(top) {
                *v = (*v as f64 - *top as f64 * cut) as f32;
            }
        }
    }
}

impl Kept for SoftS {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.high);
        k.one(&mut self.env);
    }
}

impl Effect for SoftS {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        self.soften(s, p.num("amount"), p.num("from"), p.num("freq"));
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(self);
    }
}
