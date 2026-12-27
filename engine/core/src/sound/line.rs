//! A delay line: the last moments of a sound, to be read from any distance back.

use super::frames_mut;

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

    /// Bytes it takes.
    pub fn weight(&self) -> usize {
        size_of_val(&self.s[..])
    }

    /// Writes at the line's head. `step` moves on by one.
    pub fn write(&mut self, l: f64, r: f64) {
        self.s[2 * self.i] = l as f32;
        self.s[2 * self.i + 1] = r as f32;
    }

    /// Reads ear `ch` any distance back, also between two samples. At most the line's length.
    pub fn read(&self, ch: usize, back: f64) -> f64 {
        let whole = back as usize;
        let near = self.sample(ch, whole);
        near + (self.sample(ch, whole + 1) - near) * (back - whole as f64)
    }

    fn sample(&self, ch: usize, back: usize) -> f64 {
        let n = self.s.len() / 2;
        let at = if back <= self.i { self.i - back } else { (self.i + n - back % n) % n };
        self.s[2 * at + ch] as f64
    }

    pub fn step(&mut self) {
        self.i = (self.i + 1) % (self.s.len() / 2);
    }

    /// Holds `s` back by as long as the line is, less one sample frame.
    pub fn hold_back(&mut self, s: &mut [f32]) {
        let wait = self.s.len() / 2 - 1;
        for q in frames_mut(s) {
            self.write(q[0] as f64, q[1] as f64);
            for (ch, v) in q.iter_mut().enumerate() {
                *v = self.sample(ch, wait) as f32;
            }
            self.step();
        }
    }
}
