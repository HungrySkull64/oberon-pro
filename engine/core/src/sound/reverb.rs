//! Reverb in the style of Freeverb (public domain): eight combs and four all-passes a side.

/// Their lengths in samples: Freeverb's, stretched from 44.1 to 48 kHz.
const COMBS: [usize; 8] = [1215, 1293, 1390, 1476, 1548, 1623, 1695, 1760];
const PASSES: [usize; 4] = [605, 480, 371, 245];
/// How much longer they are on the right, so that the two sides differ.
const SPREAD: usize = 25;

#[derive(Clone)]
struct Ring {
    kept: Vec<f32>,
    at: usize,
    /// For a comb: what is left of its high pitches.
    low: f64,
}

impl Ring {
    fn new(length: usize) -> Ring {
        Ring { kept: vec![0.0; length], at: 0, low: 0.0 }
    }

    fn put(&mut self, x: f64) {
        self.kept[self.at] = x as f32;
        self.at = if self.at + 1 == self.kept.len() { 0 } else { self.at + 1 };
    }

    fn comb(&mut self, x: f64, back: f64, damp: f64) -> f64 {
        let y = self.kept[self.at] as f64;
        self.low = y * (1.0 - damp) + self.low * damp;
        self.put(x * 0.03 + self.low * back);
        y
    }

    fn pass(&mut self, x: f64) -> f64 {
        let y = self.kept[self.at] as f64;
        self.put(x + y * 0.5);
        y - x
    }
}

#[derive(Clone)]
struct Side {
    combs: [Ring; 8],
    passes: [Ring; 4],
}

#[derive(Clone)]
pub struct Reverb {
    sides: [Side; 2],
}

impl Default for Reverb {
    fn default() -> Self {
        let side =
            |more| Side { combs: COMBS.map(|n| Ring::new(n + more)), passes: PASSES.map(|n| Ring::new(n + more)) };
        Reverb { sides: [side(0), side(SPREAD)] }
    }
}

impl Reverb {
    /// Takes one sample and gives the room's answer, left and right. size, damp: 0 to 1.
    pub fn step(&mut self, x: f64, size: f64, damp: f64) -> [f64; 2] {
        let back = 0.7 + 0.28 * size;
        self.sides.each_mut().map(|side| {
            let rung = side.combs.iter_mut().fold(0.0, |sum, c| sum + c.comb(x, back, damp));
            side.passes.iter_mut().fold(rung, |sum, p| p.pass(sum))
        })
    }
}
