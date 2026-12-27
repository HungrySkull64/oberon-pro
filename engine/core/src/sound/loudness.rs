//! How loud something sounds to people, the way broadcasters and streaming services
//! measure it: ITU-R BS.1770-4. Also the true peak, which counts what the wave does
//! between two samples. What is made of the numbers is in src/app/mixer/loudness.js.

use super::filter::{Filter, Shape};
use super::{frames, RATE};
use std::f64::consts::PI;

/// Frames that share one number: a tenth of a second.
const STEP: usize = RATE as usize / 10;

/// The two filters that stand for how the head and the ears change a sound, at 48 kHz.
const K_WEIGHTING: [Shape; 2] = [
    Shape {
        b0: 1.53512485958697,
        b1: -2.69169618940638,
        b2: 1.19839281085285,
        a1: -1.69065929318241,
        a2: 0.73248077421585,
    },
    Shape { b0: 1.0, b1: -2.0, b2: 1.0, a1: -1.99004745483398, a2: 0.99007225036621 },
];

/// Listens to interleaved stereo sound, a piece at a time.
#[derive(Clone, Default)]
pub struct Loudness {
    filters: [Filter; 2],
    sum: f64,
    /// Frames of the tenth of a second that isn't complete yet.
    heard: usize,
}

impl Loudness {
    /// The power, left and right added up, of each tenth of a second that is complete.
    pub fn hear(&mut self, s: &[f32]) -> Vec<f64> {
        let mut weighted = s.to_vec();
        for (filter, shape) in self.filters.iter_mut().zip(&K_WEIGHTING) {
            filter.run(&mut weighted, shape);
        }
        let mut powers = Vec::with_capacity(s.len() / 2 / STEP + 1);
        let mut rest = frames(&weighted);
        while !rest.is_empty() {
            let (now, later) = rest.split_at(rest.len().min(STEP - self.heard));
            for [l, r] in now {
                let (l, r) = (*l as f64, *r as f64);
                self.sum += l * l + r * r;
            }
            self.heard += now.len();
            if self.heard == STEP {
                powers.push(self.sum / STEP as f64);
                (self.sum, self.heard) = (0.0, 0);
            }
            rest = later;
        }
        powers
    }

    /// Frames heard of the tenth of a second that isn't complete yet.
    pub fn waiting(&self) -> usize {
        self.heard
    }
}

// ---------- True peak ----------

/// Samples on each side that say what happens in between.
const REACH: usize = 12;
/// Numbers of interleaved sound kept from the piece before.
const TAIL: usize = 4 * REACH;

/// Follows the highest point of the wave, between the samples too.
pub struct Peak {
    most: f64,
    tail: Vec<f32>,
    /// For each sample around, its weight in the points a quarter, a half and three
    /// quarters of the way to the next.
    between: [[f64; 3]; 2 * REACH],
}

impl Default for Peak {
    fn default() -> Self {
        let weight = |i: usize, x: f64| {
            let d = i as f64 - REACH as f64 + 1.0 - x;
            let window = (PI * d / (2 * REACH + 1) as f64).cos().powi(2);
            (PI * d).sin() / (PI * d) * window
        };
        let between = std::array::from_fn(|i| [0.25, 0.5, 0.75].map(|x| weight(i, x)));
        Peak { most: 0.0, tail: vec![0.0; TAIL], between }
    }
}

impl Peak {
    pub fn hear(&mut self, s: &[f32]) {
        let all = [self.tail.as_slice(), s].concat();
        // Only near a high sample can it go higher still.
        let near = self.most * 0.6;
        for around in all[..all.len() - 1].windows(TAIL - 1) {
            let [here, next] = [2 * (REACH - 1), 2 * REACH].map(|i| f64::from(around[i].abs()));
            self.most = self.most.max(here);
            if here >= near || next >= near {
                self.most = self.most.max(self.highest_between(around));
            }
        }
        self.tail = all[all.len() - TAIL..].to_vec();
    }

    /// The highest of the three points after the middle sample of one side.
    fn highest_between(&self, around: &[f32]) -> f64 {
        let mut points = [0f64; 3];
        for (x, weights) in around.iter().step_by(2).zip(&self.between) {
            for (point, weight) in points.iter_mut().zip(weights) {
                *point += weight * *x as f64;
            }
        }
        points.iter().fold(0.0, |most, p| most.max(p.abs()))
    }

    /// 1 is as high as a file can hold.
    pub fn most(&self) -> f64 {
        self.most
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(hz: f64, level: f64, turn: f64, frames: usize) -> Vec<f32> {
        let at = |i: usize| (level * (2.0 * PI * hz * i as f64 / RATE + turn).sin()) as f32;
        (0..frames).flat_map(|i| [at(i), at(i)]).collect()
    }

    #[test]
    fn a_tone_is_as_loud_as_the_standard_says() {
        // EBU Tech 3341, the first test signal: -23 dB on both sides is -23 LUFS.
        let powers = Loudness::default().hear(&tone(1000.0, 10f64.powf(-23.0 / 20.0), 0.0, 48_000));
        assert_eq!(powers.len(), 10);
        let lufs = -0.691 + 10.0 * powers[9].log10();
        assert!((lufs + 23.0).abs() < 0.05, "{lufs}");
    }

    #[test]
    fn pieces_of_any_size_give_the_same() {
        let s = tone(300.0, 0.5, 0.0, 30_000);
        let (mut whole, mut parts) = (Loudness::default(), Loudness::default());
        let powers: Vec<f64> = s.chunks(2 * 777).flat_map(|p| parts.hear(p)).collect();
        assert_eq!(whole.hear(&s), powers);
        assert_eq!(whole.waiting(), 30_000 - 6 * STEP);
        assert_eq!(parts.waiting(), whole.waiting());
        assert!(whole.hear(&[]).is_empty());
    }

    #[test]
    fn finds_the_top_between_two_samples() {
        // A quarter of the rate, caught 45° off its tops: the samples only reach 0.707.
        let mut peak = Peak::default();
        for piece in tone(RATE / 4.0, 0.5, PI / 4.0, 4800).chunks(6) {
            peak.hear(piece);
        }
        assert!((20.0 * (peak.most() / 0.5).log10()).abs() < 0.3, "{}", peak.most());
    }
}
