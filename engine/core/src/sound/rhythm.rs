//! Sound effects that follow a beat or play with time: Pump, Chop, Stutter, Backwards Bits
//! and Tape Stop.

use super::line::Line;
use super::samples::{blend, first_frame, scale, times};
use super::{frames_mut, glide_over, At, Effect, Params, RATE};

/// Parts of a beat in a second.
fn beats_a_second(p: &Params) -> f64 {
    p.num("bpm") / 60.0 * p.word("part").parse().unwrap_or(1.0)
}

#[derive(Clone)]
pub struct Pump {
    g: f64,
}

impl Default for Pump {
    fn default() -> Self {
        Pump { g: 1.0 }
    }
}

impl Effect for Pump {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let glide = glide_over(2.0);
        let curve = 0.5 * 8f64.powf(p.share("curve"));
        let part: f64 = p.word("part").parse().unwrap_or(1.0);
        let (bpm, start, length, depth) = (p.num("bpm"), p.share("start"), p.share("length"), p.share("depth"));
        for (now, [l, r]) in times(at.t).zip(frames_mut(s)) {
            let beat = now * bpm / 60.0 * part - start;
            let x = ((beat - beat.floor()) / length).min(1.0);
            self.g += (1.0 - depth * (1.0 - x).powf(curve) - self.g) * glide;
            scale(l, self.g);
            scale(r, self.g);
        }
    }
}

#[derive(Clone)]
pub struct Chop {
    g: f64,
}

impl Default for Chop {
    fn default() -> Self {
        Chop { g: 1.0 }
    }
}

impl Effect for Chop {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let rate = beats_a_second(p);
        let glide = 1.0 - (-1.0 / (0.0015 * RATE)).exp(); // fast, but without a click
        let (open, shut, start) = (p.share("open"), 1.0 - p.share("depth"), p.share("start"));
        for (now, [l, r]) in times(at.t).zip(frames_mut(s)) {
            let x = now * rate - start;
            self.g += (if x - x.floor() < open { 1.0 } else { shut } - self.g) * glide;
            scale(l, self.g);
            scale(r, self.g);
        }
    }
}

/// Frames of the longest slice: 8 seconds of stereo, as it always was.
const LONGEST_SLICE: usize = 4 * RATE as usize;

#[derive(Clone)]
pub struct Stutter {
    slice: Vec<f32>,
    /// The round of repeats that the slice is from. NaN: none yet.
    caught: f64,
}

impl Default for Stutter {
    fn default() -> Self {
        Stutter { slice: vec![0.0; 2 * LONGEST_SLICE], caught: f64::NAN }
    }
}

impl Effect for Stutter {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let (times, fade, mix) = (p.num("times"), 1.0 - p.share("fade"), p.share("mix"));
        // Counted in whole samples from where each round of repeats starts.
        let unit = (RATE / beats_a_second(p)).min(LONGEST_SLICE as f64);
        let size = unit.floor();
        let offset = p.share("start") * unit;
        let edge = (size / 4.0).min(144.0); // 3 ms, so the joins don't click
        for (n, frame) in (first_frame(at.t)..).zip(frames_mut(s)) {
            let n = n as f64;
            let round = ((n - offset) / (unit * times)).floor();
            let passed = n - (round * unit * times + offset).ceil();
            let nth = (passed / size).floor().min(times - 1.0);
            let at = (passed - nth * size).min(size - 1.0);
            let place = 2 * (at as usize).min(LONGEST_SLICE - 1);
            let kept = &mut self.slice[place..place + 2];
            if nth == 0.0 {
                // The first time it plays as it is, and is remembered.
                if at == 0.0 {
                    self.caught = round;
                }
                kept.copy_from_slice(frame);
            } else if self.caught == round {
                let g = (at / edge).min((size - at) / edge).min(1.0) * fade.powf(nth);
                for (x, kept) in frame.iter_mut().zip(kept) {
                    blend(x, *kept as f64 * g, mix);
                }
            }
        }
    }

    fn weight(&self) -> usize {
        size_of_val(&self.slice[..])
    }
}

#[derive(Clone)]
pub struct Backwards {
    line: Line,
}

impl Default for Backwards {
    fn default() -> Self {
        Backwards { line: Line::new(4 * RATE as usize + 8) }
    }
}

impl Effect for Backwards {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let size = (p.num("length") / 1000.0 * RATE + 0.5).floor().max(1.0);
        let edge = (size / 4.0).min(240.0);
        let mix = p.share("mix");
        for (n, frame) in (first_frame(at.t)..).zip(frames_mut(s)) {
            self.line.write(frame[0] as f64, frame[1] as f64);
            // Going back two samples for every one that passes plays the last piece in reverse.
            let at = n.rem_euclid(size as i64) as f64;
            let g = (at / edge).min((size - at) / edge).min(1.0);
            for (ch, x) in frame.iter_mut().enumerate() {
                blend(x, self.line.read(ch, 2.0 * at) * g, mix);
            }
            self.line.step();
        }
    }

    fn weight(&self) -> usize {
        self.line.weight()
    }
}

/// Samples Tape Stop can fall behind: 12 seconds.
const LONGEST_STOP: usize = 12 * RATE as usize;

#[derive(Clone)]
pub struct TapeStop {
    line: Line,
    behind: f64,
    loud: f64,
}

impl Default for TapeStop {
    fn default() -> Self {
        TapeStop { line: Line::new(LONGEST_STOP), behind: 0.0, loud: 1.0 }
    }
}

impl Effect for TapeStop {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let speed = p.share("speed");
        let glide = glide_over(8.0);
        for frame in frames_mut(s) {
            self.line.write(frame[0] as f64, frame[1] as f64);
            self.behind = (self.behind + 1.0 - speed).min((LONGEST_STOP - 4) as f64);
            self.loud += ((speed * 5.0).min(1.0) - self.loud) * glide;
            // Back at full speed: fade out, catch up, and fade in again.
            if speed > 0.999 && self.behind > 1.0 {
                self.loud += (0.0 - self.loud) * glide * 4.0;
                if self.loud < 0.02 {
                    self.behind = 0.0;
                }
            }
            *frame = [0, 1].map(|ch| (self.line.read(ch, self.behind) * self.loud) as f32);
            self.line.step();
        }
    }

    fn weight(&self) -> usize {
        self.line.weight()
    }
}
