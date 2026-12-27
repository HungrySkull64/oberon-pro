//! Sound effects that keep moving: Wah, Chorus, Phaser, Tremble, Tape Wobble and Orbit.
//! Filter Sweep is in filters.rs.

use super::filter::{shape, Filter, Kind};
use super::line::Line;
use super::reverb::Reverb;
use super::samples::{blend, middle, scale, times};
use super::{frames_mut, At, Effect, Params, RATE};
use std::f64::consts::PI;

/// Frames the wah's filter holds still for.
const WAH_STEP: usize = 32;

#[derive(Clone, Default)]
pub struct Wah {
    loud: f64,
    filter: Filter,
}

impl Effect for Wah {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let by_time = p.word("kind") == "time";
        let gain = if by_time { 2.2 } else { 4.5 }; // so it stays as loud as it was
        let (low, high) = (p.num("low"), p.num("high"));
        let q = 0.8 + p.share("peak") * 7.0;
        let mut wet = s.to_vec();
        for (n, piece) in wet.chunks_mut(2 * WAH_STEP).enumerate() {
            let peak = f64::from(piece.iter().fold(0f32, |most, x| most.max(x.abs())));
            self.loud += (peak - self.loud) * if peak > self.loud { 0.12 } else { 0.012 };
            let now = at.t + (n * WAH_STEP) as f64 / RATE;
            let swing = 0.5 - 0.5 * (2.0 * PI * p.num("speed") * now).cos();
            let open = if by_time { swing } else { (self.loud * 2.0).min(1.0) };
            self.filter.run(piece, &shape(Kind::BandPass, low * (high / low).powf(open), q, 0.0));
        }
        let mix = p.share("mix");
        for (x, wet) in s.iter_mut().zip(wet) {
            blend(x, wet as f64 * gain, mix);
        }
    }
}

#[derive(Clone)]
pub struct Chorus {
    line: Line,
    back: [f64; 2],
}

impl Default for Chorus {
    fn default() -> Self {
        Chorus { line: Line::new(8192), back: [0.0; 2] }
    }
}

impl Effect for Chorus {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let base = p.num("time") / 1000.0 * RATE;
        let (rate, depth, repeat, mix) = (p.num("rate"), p.share("depth"), p.share("repeat"), p.share("mix"));
        for (now, frame) in times(at.t).zip(frames_mut(s)) {
            let [l, r] = [0, 1].map(|ch| frame[ch] as f64 + self.back[ch]);
            self.line.write(l, r);
            let a = 2.0 * PI * rate * now;
            for (ch, x) in frame.iter_mut().enumerate() {
                let sway = (a + ch as f64 * 1.6).sin();
                let wet = self.line.read(ch, 1.0 + base * (1.0 + depth * 0.9 * sway));
                self.back[ch] = wet * repeat;
                *x = (*x as f64 * (1.0 - mix * 0.5) + wet * mix * 0.7) as f32;
            }
            self.line.step();
        }
    }
}

/// The most filters in a row on one side: two for each notch.
const STAGES: usize = 12;

#[derive(Clone, Default)]
pub struct Phaser {
    stages: [[f64; STAGES]; 2],
    last: [f64; 2],
}

impl Effect for Phaser {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let (speed, depth, back, mix) = (p.num("speed"), p.share("depth"), p.share("back"), p.share("mix"));
        let count = ((p.num("stages") * 2.0).ceil() as usize).min(STAGES);
        for (now, frame) in times(at.t).zip(frames_mut(s)) {
            let a = 2.0 * PI * speed * now;
            for (ch, sample) in frame.iter_mut().enumerate() {
                let hz = 700.0 * 6f64.powf((a + ch as f64 * 0.8).sin() * depth);
                let w = (PI * hz / RATE).tan();
                let k = (w - 1.0) / (w + 1.0);
                let mut x = *sample as f64 + self.last[ch] * back;
                for m in &mut self.stages[ch][..count] {
                    let y = k * x + *m;
                    *m = x - k * y;
                    x = y;
                }
                self.last[ch] = x;
                blend(sample, x, mix);
            }
        }
    }
}

#[derive(Clone)]
pub struct Tremble;

impl Effect for Tremble {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let hard = 1.0 + p.share("hard").powi(2) * 20.0;
        let most = hard.tanh();
        let (speed, depth, apart) = (p.num("speed"), p.share("depth"), p.share("apart"));
        for (now, frame) in times(at.t).zip(frames_mut(s)) {
            let a = 2.0 * PI * speed * now;
            for (ch, x) in frame.iter_mut().enumerate() {
                let wave = ((a + ch as f64 * PI * apart).sin() * hard).tanh() / most;
                scale(x, 1.0 - depth * (0.5 - 0.5 * wave));
            }
        }
    }
}

#[derive(Clone)]
pub struct Wobble {
    line: Line,
    filter: Filter,
}

impl Default for Wobble {
    fn default() -> Self {
        Wobble { line: Line::new(8192), filter: Filter::default() }
    }
}

impl Effect for Wobble {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let (drift, flutter) = (p.share("drift") * 190.0, p.share("flutter") * 120.0);
        let [drifts, flutters] = ["driftSpeed", "flutterSpeed"].map(|key| p.num(key));
        for (now, frame) in times(at.t).zip(frames_mut(s)) {
            let a = 2.0 * PI * now;
            let slow = ((a * drifts).sin() + 0.4 * (a * drifts * 2.3 + 1.0).sin()) / drifts;
            let fast = (a * flutters).sin() / flutters;
            let back = (400.0 + 270.0 / drifts + drift * slow + flutter * fast).clamp(2.0, 8000.0);
            self.line.write(frame[0] as f64, frame[1] as f64);
            *frame = [0, 1].map(|ch| self.line.read(ch, back) as f32);
            self.line.step();
        }
        let dull = p.share("dull");
        if dull != 0.0 {
            self.filter.run(s, &shape(Kind::LowPass, 20000.0 * 0.15f64.powf(dull), 0.707, 0.0));
        }
    }
}

#[derive(Clone)]
pub struct Orbit {
    line: Line,
    low: [f64; 2],
    reverb: Reverb,
}

impl Default for Orbit {
    fn default() -> Self {
        Orbit { line: Line::new(256), low: [0.0; 2], reverb: Reverb::default() }
    }
}

impl Effect for Orbit {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let (width, behind, room) = (p.share("width"), p.share("behind"), p.share("room"));
        let speed = p.num("speed") * if p.word("way") == "-1" { -1.0 } else { 1.0 };
        for (now, frame) in times(at.t).zip(frames_mut(s)) {
            let a = 2.0 * PI * speed * now;
            let side = a.sin() * width;
            let back = (0.5 - 0.5 * a.cos()) * behind;
            let mid = middle(frame);
            let [l, r] = frame.map(|x| x as f64 + (mid - x as f64) * width);
            self.line.write(l, r);
            let answer = if room == 0.0 { [0.0; 2] } else { self.reverb.step(mid * 2.0, 0.45, 0.5) };
            for (ch, x) in frame.iter_mut().enumerate() {
                // The far ear hears it later, softer and duller; so does everything behind.
                let far = if ch == 0 { side } else { -side }.max(0.0);
                let heard = self.line.read(ch, 1.0 + far * 30.0) * (1.0 - far * 0.72) * (1.0 - back * 0.25);
                self.low[ch] += (heard - self.low[ch]) * (1.0 - 0.6 * far - 0.35 * back * (1.0 - far));
                *x = (self.low[ch] + answer[ch] * room * (0.5 + back * 0.5)) as f32;
            }
            self.line.step();
        }
    }
}
