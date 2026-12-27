//! Sound effects for tone: Drive, Bit Crush, Deep Bass, Sparkle and Old Record.

use super::filter::{shape, Filter, Kind};
use super::line::Line;
use super::pitch::noise_at;
use super::samples::{add, blend, first_frame};
use super::{db_gain, frames_mut, At, Effect, Params, RATE};
use std::f64::consts::PI;

const Q: f64 = 0.707;

#[derive(Clone)]
pub struct Drive;

impl Effect for Drive {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let k = 1.0 + p.share("amount").powi(2) * 40.0;
        let level = 1.0 / (k * 0.5).tanh() / 2.0; // keeps a half-scale signal about as loud
        let mix = p.share("mix");
        s.iter_mut().for_each(|x| blend(x, (*x as f64 * k).tanh() * level, mix));
    }
}

#[derive(Clone)]
pub struct Crush {
    phase: f64,
    held: [f64; 2],
}

impl Default for Crush {
    fn default() -> Self {
        Crush { phase: 1.0, held: [0.0; 2] }
    }
}

impl Effect for Crush {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let levels = 2f64.powf(p.num("bits") - 1.0);
        let mix = p.share("mix");
        let step = p.num("rate") / RATE;
        for frame in frames_mut(s) {
            self.phase += step;
            if self.phase >= 1.0 {
                self.phase -= self.phase.floor();
                self.held = frame.map(|x| (x as f64 * levels + 0.5).floor() / levels);
            }
            for (x, held) in frame.iter_mut().zip(self.held) {
                blend(x, held, mix);
            }
        }
    }
}

#[derive(Clone, Default)]
pub struct Bass {
    filters: [Filter; 3],
}

impl Effect for Bass {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let [first, second, third] = &mut self.filters;
        let mut low = s.to_vec();
        let below = shape(Kind::LowPass, p.num("freq"), Q, 0.0);
        first.run(&mut low, &below);
        second.run(&mut low, &below);
        let up = db_gain(p.num("amount")) - 1.0;
        let grit = p.share("grit");
        let mut above: Vec<f32> = low.iter().map(|x| ((*x as f64 * 6.0).tanh() * 0.5 * grit) as f32).collect();
        third.run(&mut above, &shape(Kind::HighPass, p.num("freq"), Q, 0.0));
        for ((x, low), above) in s.iter_mut().zip(low).zip(above) {
            add(x, low as f64 * up + above as f64);
        }
    }
}

#[derive(Clone, Default)]
pub struct Air {
    filters: [Filter; 2],
}

impl Effect for Air {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let above = shape(Kind::HighPass, p.num("freq"), Q, 0.0);
        let mut top = s.to_vec();
        self.filters[0].run(&mut top, &above);
        top.iter_mut().for_each(|x| *x = ((*x as f64 * 4.0 + 0.3).tanh() - 0.2913) as f32);
        self.filters[1].run(&mut top, &above);
        let amount = p.share("amount");
        for (x, top) in s.iter_mut().zip(top) {
            add(x, top as f64 * amount * 0.6);
        }
    }
}

#[derive(Clone)]
pub struct Vinyl {
    line: Line,
    pop: f64,
    filters: [Filter; 2],
}

impl Default for Vinyl {
    fn default() -> Self {
        Vinyl { line: Line::new(2048), pop: 0.0, filters: Default::default() }
    }
}

impl Effect for Vinyl {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let bend = p.share("bend") * 0.9;
        let often = 1.0 - 0.0006 * p.share("crackle");
        let hiss = p.share("hiss");
        for (n, frame) in (first_frame(at.t)..).zip(frames_mut(s)) {
            self.line.write(frame[0] as f64, frame[1] as f64);
            let back = 700.0 * (1.0 + bend * (2.0 * PI * 0.55 * n as f64 / RATE).sin()); // 33 turns a minute
            if noise_at(n, 1) > often {
                self.pop = noise_at(n, 2);
            }
            self.pop *= 0.72;
            let dirt = self.pop * 0.5 + noise_at(n, 3) * 0.02 * hiss;
            *frame = [0, 1].map(|ch| (self.line.read(ch, back) + dirt) as f32);
            self.line.step();
        }
        let age = p.share("age");
        self.filters[0].run(s, &shape(Kind::LowPass, 20000.0 * 0.2f64.powf(age), Q, 0.0));
        self.filters[1].run(s, &shape(Kind::HighPass, 20.0 * 12f64.powf(age), Q, 0.0));
    }
}
