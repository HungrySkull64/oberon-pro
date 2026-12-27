//! Sound effects of our own: Submerge, Tide, Whirlpool, Siren Song and Shoreline.

use super::filter::{shape, Filter, Kind};
use super::line::Line;
use super::pitch::{noise_at, speed_of, Shifter};
use super::reverb::Reverb;
use super::samples::{add, first_frame, scale, times};
use super::{frames, frames_mut, At, Effect, Params, RATE};
use std::f64::consts::PI;

/// Frames a moving filter holds still for.
const STEP: usize = 64;

#[derive(Clone)]
pub struct Submerge {
    line: Line,
    filters: [Filter; 2],
}

impl Default for Submerge {
    fn default() -> Self {
        Submerge { line: Line::new(4096), filters: Default::default() }
    }
}

impl Effect for Submerge {
    /// A lowpass that breathes, plus a slow wobble in pitch.
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let (depth, sway) = (p.share("depth"), p.share("sway"));
        for (now, frame) in times(at.t).zip(frames_mut(s)) {
            self.line.write(frame[0] as f64, frame[1] as f64);
            *frame = [0, 1].map(|ch| {
                let wobble = (2.0 * PI * 0.35 * now + ch as f64 * 0.9).sin();
                self.line.read(ch, 1200.0 + 700.0 * sway * wobble) as f32
            });
            self.line.step();
        }
        for (now, piece) in times(at.t).step_by(STEP).zip(s.chunks_mut(2 * STEP)) {
            let hz = 9000.0 * 0.028f64.powf(depth) * (1.0 + 0.35 * sway * (2.0 * PI * 0.21 * now).sin());
            let filter = shape(Kind::LowPass, hz, 0.8, 0.0);
            self.filters.iter_mut().for_each(|m| m.run(piece, &filter));
        }
    }
}

#[derive(Clone)]
pub struct Tide;

impl Effect for Tide {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let (amount, speed) = (p.share("amount"), p.num("speed"));
        for (now, [l, r]) in times(at.t).zip(frames_mut(s)) {
            let a = 2.0 * PI * speed * now;
            let swell = 1.0 - amount * 0.75 * (0.5 - 0.5 * (a * 2.0).cos());
            let side = amount * 0.8 * a.sin();
            scale(l, swell * (1.0 - side.max(0.0)));
            scale(r, swell * (1.0 + side.min(0.0)));
        }
    }
}

#[derive(Clone)]
pub struct Whirlpool {
    line: Line,
    turn: Line,
    shifter: Shifter,
}

impl Default for Whirlpool {
    fn default() -> Self {
        Whirlpool { line: Line::new(2 * RATE as usize), turn: Line::new(8192), shifter: Shifter::default() }
    }
}

impl Effect for Whirlpool {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        const SIZE: f64 = 2400.0;
        let time = p.num("time");
        let delay = (time / 1000.0 * RATE - SIZE / 2.0).max(1.0);
        let climb = speed_of(p.num("climb"), SIZE);
        let (repeat, mix, spin) = (p.num("repeat"), p.num("mix"), p.share("spin"));
        for (now, frame) in times(at.t).zip(frames_mut(s)) {
            let [l, r] = [0, 1].map(|ch| self.line.read(ch, delay));
            self.turn.write(l, r);
            self.shifter.step(climb);
            let [l, r] = [0, 1].map(|ch| self.shifter.read(&self.turn, ch, SIZE));
            self.turn.step();
            let side = (2.0 * PI * now * 250.0 / time).sin() * spin;
            let wet = [
                l * (1.0 - side).min(1.0) + r * (-side).max(0.0) * 0.6,
                r * (1.0 + side).min(1.0) + l * side.max(0.0) * 0.6,
            ];
            let [l, r] = [0, 1].map(|ch| frame[ch] as f64 + (wet[ch] * repeat / 100.0).tanh());
            self.line.write(l, r);
            self.line.step();
            for (x, wet) in frame.iter_mut().zip(wet) {
                add(x, wet * mix / 100.0);
            }
        }
    }

    fn weight(&self) -> usize {
        self.line.weight()
    }
}

#[derive(Clone)]
pub struct Siren {
    line: Line,
    reverb: Reverb,
    shifter: Shifter,
    sung: f64,
}

impl Default for Siren {
    fn default() -> Self {
        Siren { line: Line::new(8192), reverb: Reverb::default(), shifter: Shifter::default(), sung: 0.0 }
    }
}

impl Effect for Siren {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        const SIZE: f64 = 4000.0;
        let speed = speed_of(p.num("shift"), SIZE);
        let (size, damp, sing, mix) = (p.share("size"), 0.8 * p.share("soft"), p.share("sing"), p.num("mix"));
        for frame in frames_mut(s) {
            let x = frame[0] as f64 + frame[1] as f64 + self.sung;
            let answer = self.reverb.step(x, size, damp);
            self.line.write(answer[0], answer[1]);
            self.shifter.step(speed);
            let up: f64 = [0, 1].iter().map(|ch| self.shifter.read(&self.line, *ch, SIZE)).sum();
            self.sung = up.tanh() * sing * 0.8;
            self.line.step();
            for (x, answer) in frame.iter_mut().zip(answer) {
                let wet = answer + self.sung * 0.5;
                *x = (*x as f64 * (1.0 - mix / 200.0) + wet * mix / 100.0) as f32;
            }
        }
    }
}

#[derive(Clone, Default)]
pub struct Shoreline {
    sea: Filter,
    under: Filter,
}

/// How high a wave is, `x` being how far through it is (0 to 1). It rises slowly, breaks,
/// then runs back down the beach.
fn wave(x: f64) -> f32 {
    let height = if x < 0.45 { (x / 0.45).powi(3) } else { (1.0 - (x - 0.45) / 0.55).powf(1.6) };
    height as f32
}

impl Effect for Shoreline {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let speed = p.num("speed");
        let (pull, waves) = (p.share("pull"), p.share("waves"));
        let bright = 0.15 + 0.85 * p.share("bright");
        let swell: Vec<f32> = times(at.t).take(s.len() / 2).map(|now| wave((now * speed).rem_euclid(1.0))).collect();
        let mut sea: Vec<f32> = (first_frame(at.t)..)
            .zip(&swell)
            .flat_map(|(n, swell)| [7, 8].map(|seed| (noise_at(n, seed) * (0.06 + 0.94 * *swell as f64)) as f32))
            .collect();
        for ((sea, s), swell) in sea.chunks_mut(2 * STEP).zip(s.chunks_mut(2 * STEP)).zip(swell.chunks(STEP)) {
            let swell = swell[0] as f64;
            let hz = 300.0 + swell * 9000.0 * bright;
            self.sea.run(sea, &shape(Kind::LowPass, hz, 0.6, 0.0));
            let under = 20000.0 * 0.03f64.powf(swell * pull);
            self.under.run(s, &shape(Kind::LowPass, under, 0.707, 0.0));
        }
        for ((frame, sea), swell) in frames_mut(s).iter_mut().zip(frames(&sea)).zip(swell) {
            let g = 1.0 - 0.55 * swell as f64 * pull;
            for (x, sea) in frame.iter_mut().zip(sea) {
                *x = (*x as f64 * g + *sea as f64 * 0.35 * waves) as f32;
            }
        }
    }
}
