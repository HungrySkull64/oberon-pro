//! Sound effects for space: Echo, Bouncing Echo, Room, Next Room and Width.

use super::filter::{shape, Filter, Kind};
use super::line::Line;
use super::reverb::Reverb;
use super::samples::{add, blend, middle};
use super::{frames_mut, At, Effect, Params, RATE};

/// Samples the echoes can look back: 2 seconds.
const LONGEST: usize = 2 * RATE as usize;

#[derive(Clone)]
pub struct Echo {
    line: Line,
}

impl Default for Echo {
    fn default() -> Self {
        Echo { line: Line::new(LONGEST) }
    }
}

impl Effect for Echo {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let delay = (p.num("time") / 1000.0 * RATE).max(1.0);
        let (repeat, mix) = (p.share("repeat"), p.share("mix"));
        for frame in frames_mut(s) {
            let wet = [0, 1].map(|ch| self.line.read(ch, delay));
            let [l, r] = [0, 1].map(|ch| frame[ch] as f64 + wet[ch] * repeat);
            self.line.write(l, r);
            self.line.step();
            for (x, wet) in frame.iter_mut().zip(wet) {
                add(x, wet * mix);
            }
        }
    }

    fn weight(&self) -> usize {
        self.line.weight()
    }
}

#[derive(Clone)]
pub struct Bounce {
    line: Line,
    low: [f64; 2],
}

impl Default for Bounce {
    fn default() -> Self {
        Bounce { line: Line::new(LONGEST), low: [0.0; 2] }
    }
}

impl Effect for Bounce {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let delay = (p.num("time") / 1000.0 * RATE).max(1.0);
        let (back, cross, mix) = (p.share("repeat"), p.share("width"), p.share("mix"));
        let open = 1.0 - 0.85 * p.share("dull");
        for frame in frames_mut(s) {
            let wet = [0, 1].map(|ch| self.line.read(ch, delay));
            for (low, wet) in self.low.iter_mut().zip(wet) {
                *low += (wet - *low) * open;
            }
            let send = |ch: usize| self.low[ch] * (1.0 - cross) + self.low[1 - ch] * cross;
            // New sound goes in on the left only when the echo is fully side to side.
            let left = frame[0] as f64 * (1.0 - cross) + middle(frame) * cross;
            let right = frame[1] as f64 * (1.0 - cross);
            self.line.write(left + send(0) * back, right + send(1) * back);
            self.line.step();
            for (x, wet) in frame.iter_mut().zip(wet) {
                add(x, wet * mix);
            }
        }
    }

    fn weight(&self) -> usize {
        self.line.weight()
    }
}

/// Sound in a room: the sound itself, `dry` times as loud, and the room's answer.
fn in_room(frame: &mut [f32; 2], dry: f64, answer: [f64; 2], wet: f64) {
    for (x, answer) in frame.iter_mut().zip(answer) {
        *x = (*x as f64 * dry + answer * wet) as f32;
    }
}

#[derive(Clone, Default)]
pub struct Room {
    reverb: Reverb,
}

impl Effect for Room {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let (size, damp, mix) = (p.share("size"), 0.8 * p.share("damp"), p.share("mix"));
        for frame in frames_mut(s) {
            let answer = self.reverb.step(frame[0] as f64 + frame[1] as f64, size, damp);
            in_room(frame, 1.0 - mix * 0.5, answer, mix);
        }
    }
}

#[derive(Clone, Default)]
pub struct NextRoom {
    filters: [Filter; 3],
    reverb: Reverb,
}

impl Effect for NextRoom {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let shut = 1.0 - p.share("door");
        let hz = 18000.0 * (0.05 - 0.035 * p.share("wall")).powf(shut);
        for frame in frames_mut(s) {
            let mid = middle(frame);
            frame.iter_mut().for_each(|x| blend(x, mid, shut));
        }
        let wall = shape(Kind::LowPass, hz, 0.707, 0.0);
        self.filters[0].run(s, &wall);
        self.filters[1].run(s, &wall);
        // Walls hum along with the bass.
        self.filters[2].run(s, &shape(Kind::Peak, 130.0, 1.5, 7.0 * shut));
        let wet = p.share("room") * (0.35 + 0.65 * shut);
        for frame in frames_mut(s) {
            let answer = self.reverb.step(frame[0] as f64 + frame[1] as f64, 0.35, 0.6);
            in_room(frame, 1.0 - shut * 0.35, answer, wet);
        }
    }
}

#[derive(Clone)]
pub struct Width;

impl Effect for Width {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let width = p.share("width") * if p.word("swap") == "swap" { -1.0 } else { 1.0 };
        for frame in frames_mut(s) {
            let mid = middle(frame);
            let side = (frame[0] as f64 - frame[1] as f64) / 2.0 * width;
            *frame = [(mid + side) as f32, (mid - side) as f32];
        }
    }
}
