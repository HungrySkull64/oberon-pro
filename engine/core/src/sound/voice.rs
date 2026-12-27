//! Sound effects made for voices: Pitch, Harmony, Talking Box, Robot, Vocal Cut, Phone
//! Call and Speaker. Voice Synth is in synth.rs.

use super::filter::{shape, Filter, Kind, Shape};
use super::line::Line;
use super::pitch::{noise_at, speed_of, Shifter};
use super::samples::{add, blend, first_frame, middle, scale};
use super::{frames, frames_mut, At, Effect, Params, RATE};
use std::f64::consts::PI;

#[derive(Clone)]
pub struct Pitch {
    line: Line,
    shifter: Shifter,
}

impl Default for Pitch {
    fn default() -> Self {
        Pitch { line: Line::new(16384), shifter: Shifter::default() }
    }
}

impl Effect for Pitch {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let size = 1024.0 + p.share("smooth") * 4096.0;
        let speed = speed_of(p.num("shift") + p.share("fine"), size);
        let mix = p.share("mix");
        for frame in frames_mut(s) {
            self.line.write(frame[0] as f64, frame[1] as f64);
            self.shifter.step(speed);
            for (ch, x) in frame.iter_mut().enumerate() {
                blend(x, self.shifter.read(&self.line, ch, size), mix);
            }
            self.line.step();
        }
    }
}

#[derive(Clone)]
pub struct Harmony {
    line: Line,
    voices: [Shifter; 2],
}

impl Default for Harmony {
    fn default() -> Self {
        Harmony { line: Line::new(8192), voices: [0.0, 0.3].map(Shifter::from) }
    }
}

impl Effect for Harmony {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        const SIZE: f64 = 3000.0;
        let speeds = ["one", "two"].map(|key| speed_of(p.num(key), SIZE));
        let (level, dry) = (p.num("level"), p.num("dry"));
        let far = 1.0 - p.share("spread");
        for frame in frames_mut(s) {
            let mid = middle(frame);
            self.line.write(mid, mid);
            for (voice, speed) in self.voices.iter_mut().zip(speeds) {
                voice.step(speed);
            }
            let [a, b] = self.voices.each_ref().map(|voice| voice.read(&self.line, 0, SIZE) * level / 100.0);
            let [l, r] = frame.map(|x| x as f64 * dry / 100.0);
            *frame = [(l + a + b * far) as f32, (r + a * far + b) as f32];
            self.line.step();
        }
    }
}

/// Where the mouth rings for each vowel (three peaks, in Hz), and how strongly.
const VOWELS: [[f64; 3]; 5] = [
    [730.0, 1090.0, 2440.0],
    [530.0, 1840.0, 2480.0],
    [270.0, 2290.0, 3010.0],
    [570.0, 840.0, 2410.0],
    [300.0, 870.0, 2240.0],
];
const VOWEL_GAIN: [f64; 3] = [1.0, 0.7, 0.35];
/// Frames the mouth holds still for.
const MOUTH_STEP: usize = 64;

#[derive(Clone, Default)]
pub struct Talk {
    peaks: [Filter; 3],
}

impl Effect for Talk {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let sharp = p.num("sharp");
        let mut wet = vec![0f32; s.len()];
        for (k, memory) in self.peaks.iter_mut().enumerate() {
            let mut part = s.to_vec();
            for (n, piece) in part.chunks_mut(2 * MOUTH_STEP).enumerate() {
                let now = at.t + (n * MOUTH_STEP) as f64 / RATE;
                let sway = (0.5 - 0.5 * (2.0 * PI * p.num("speed") * now).cos()) * p.num("move");
                let x = (p.num("vowel") + sway).min(100.0) / 100.0 * (VOWELS.len() - 1) as f64;
                let vowel = (x as usize).min(VOWELS.len() - 2);
                let hz = VOWELS[vowel][k] + (VOWELS[vowel + 1][k] - VOWELS[vowel][k]) * (x - vowel as f64);
                memory.run(piece, &shape(Kind::BandPass, hz, 3.0 + sharp / 8.0, 0.0));
            }
            for (wet, part) in wet.iter_mut().zip(part) {
                add(wet, part as f64 * VOWEL_GAIN[k] * (1.6 + sharp / 40.0));
            }
        }
        let amount = p.share("amount");
        for (x, wet) in s.iter_mut().zip(wet) {
            blend(x, wet as f64, amount);
        }
    }
}

#[derive(Clone, Default)]
pub struct Ring {
    turn: f64,
}

impl Effect for Ring {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let mix = p.share("mix");
        let step = 2.0 * PI * p.num("freq") / RATE;
        for [l, r] in frames_mut(s) {
            self.turn = (self.turn + step) % (2.0 * PI);
            let g = 1.0 - mix + mix * 1.4 * self.turn.sin();
            scale(l, g);
            scale(r, g);
        }
    }
}

#[derive(Clone, Default)]
pub struct Middle {
    filter: Filter,
}

impl Effect for Middle {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let k = p.share("amount");
        let sides = p.word("keep") == "sides";
        let mut low: Vec<f32> = frames(s).iter().flat_map(|frame| [middle(frame) as f32, 0.0]).collect();
        self.filter.run(&mut low, &shape(Kind::LowPass, p.num("bass"), 0.707, 0.0));
        for (frame, low) in frames_mut(s).iter_mut().zip(low.iter().step_by(2)) {
            let mid = middle(frame);
            let side = (frame[0] as f64 - frame[1] as f64) / 2.0;
            // Bass is nearly always in the middle, so it is put back or taken out by itself.
            let bass = *low as f64 * k;
            let centre = if sides { mid * (1.0 - k) + bass } else { mid - bass };
            let edge = if sides { side } else { side * (1.0 - k) };
            *frame = [(centre + edge) as f32, (centre - edge) as f32];
        }
    }
}

fn to_mono(s: &mut [f32]) {
    for frame in frames_mut(s) {
        *frame = [middle(frame) as f32; 2];
    }
}

/// The same filter twice, which cuts twice as steeply.
fn run_twice(filter: &Shape, s: &mut [f32], memories: &mut [Filter]) {
    memories.iter_mut().for_each(|m| m.run(s, filter));
}

#[derive(Clone, Default)]
pub struct Phone {
    filters: [Filter; 4],
}

impl Effect for Phone {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let mut wet = s.to_vec();
        to_mono(&mut wet);
        run_twice(&shape(Kind::HighPass, 420.0, 0.8, 0.0), &mut wet, &mut self.filters[..2]);
        wet.iter_mut().for_each(|x| *x = ((*x as f64 * 5.0).tanh() * 0.45) as f32);
        run_twice(&shape(Kind::LowPass, 3000.0, 0.9, 0.0), &mut wet, &mut self.filters[2..]);
        let mix = p.share("mix");
        for (x, wet) in s.iter_mut().zip(wet) {
            blend(x, wet as f64, mix);
        }
    }
}

/// Cut below, cut above, how hard it is pushed, where it honks, hiss.
fn speaker(kind: &str) -> [f64; 5] {
    match kind {
        "megaphone" => [500.0, 3800.0, 9.0, 1900.0, 0.002],
        "walkie" => [450.0, 2600.0, 14.0, 1200.0, 0.02],
        "laptop" => [380.0, 9000.0, 1.5, 2600.0, 0.0],
        "tannoy" => [320.0, 3200.0, 4.0, 900.0, 0.006],
        _ => [180.0, 5200.0, 2.0, 1400.0, 0.004], // a radio
    }
}

#[derive(Clone, Default)]
pub struct Speaker {
    filters: [Filter; 5],
}

impl Effect for Speaker {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let [low, high, drive, honk, hiss] = speaker(p.word("kind"));
        let push = 1.0 + drive * (p.num("push") / 50.0);
        let noise = p.num("noise") / 50.0;
        let mut wet = s.to_vec();
        to_mono(&mut wet);
        run_twice(&shape(Kind::HighPass, low, 0.8, 0.0), &mut wet, &mut self.filters[..2]);
        self.filters[2].run(&mut wet, &shape(Kind::Peak, honk, 1.4, 9.0));
        for (n, frame) in (first_frame(at.t)..).zip(frames_mut(&mut wet)) {
            let hiss = noise_at(n, 4) * hiss * noise;
            *frame = frame.map(|x| ((x as f64 * push).tanh() / push.sqrt() * 1.2 + hiss) as f32);
        }
        run_twice(&shape(Kind::LowPass, high, 0.8, 0.0), &mut wet, &mut self.filters[3..]);
        let mix = p.share("mix");
        for (x, wet) in s.iter_mut().zip(wet) {
            blend(x, wet as f64, mix);
        }
    }
}
