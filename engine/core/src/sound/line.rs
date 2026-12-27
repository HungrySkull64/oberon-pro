//! A delay line: the last moments of a sound, to be read from any distance back.

use super::frames_mut;
use super::keep::{Keep, Kept};

#[derive(Clone, Default)]
pub struct Line {
    s: Vec<f32>, // left and right by turns, going round
    i: usize,    // the sample frame written next
}

impl Line {
    /// Holds `frames` sample frames.
    pub fn new(frames: usize) -> Line {
        Line { s: vec![0.0; 2 * frames], i: 0 }
    }

    /// Writes at the line's head. `step` moves on by one.
    pub fn write(&mut self, l: f64, r: f64) {
        self.s[2 * self.i] = l as f32;
        self.s[2 * self.i + 1] = r as f32;
    }

    /// Reads ear `ch` any distance back, also between two samples. At most the line's length.
    pub fn read(&self, ch: usize, back: f64) -> f64 {
        let whole = back.floor();
        let near = self.sample(ch, whole as isize);
        near + (self.sample(ch, whole as isize + 1) - near) * (back - whole)
    }

    fn sample(&self, ch: usize, back: isize) -> f64 {
        let n = (self.s.len() / 2) as isize;
        let mut at = self.i as isize - back;
        if at < 0 {
            at = at.rem_euclid(n);
        }
        self.s[2 * at as usize + ch] as f64
    }

    pub fn step(&mut self) {
        self.i = (self.i + 1) % (self.s.len() / 2);
    }

    /// Holds `s` back by as long as the line is, less one sample frame.
    pub fn hold_back(&mut self, s: &mut [f32]) {
        let wait = (self.s.len() / 2 - 1) as isize;
        for q in frames_mut(s) {
            self.write(q[0] as f64, q[1] as f64);
            for (ch, v) in q.iter_mut().enumerate() {
                *v = self.sample(ch, wait) as f32;
            }
            self.step();
        }
    }
}

impl Kept for Line {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.s);
        k.one(&mut self.i);
    }
}
