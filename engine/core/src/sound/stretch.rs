//! Playing sound faster or slower without changing its pitch. It is cut into short pieces,
//! laid closer together or further apart, each moved a little to where it joins the one
//! before best, and crossfaded.

use crate::line_up::products;
use std::f64::consts::PI;
use std::sync::LazyLock;

/// Sample frames in a piece: 40 ms.
pub const PIECE: usize = 1920;
const PIECE_STEP: i64 = PIECE as i64;
/// How far a piece may move to join well.
const REACH: i64 = 560;
/// Up to this far out of place (5 ms), just carry on.
const LOOSE: i64 = 240;

/// How far the next piece has come up at each of its sample frames, from 0 to 1.
static RISE: LazyLock<Vec<f64>> =
    LazyLock::new(|| (0..PIECE).map(|i| 0.5 - 0.5 * (PI * (i as f64 + 0.5) / PIECE as f64).cos()).collect());

/// The part of the media's sound there is to work with: interleaved stereo, from its
/// sample frame `first` on. Around it is silence.
#[derive(Clone, Copy)]
pub struct Heard<'a> {
    pub sound: &'a [f32],
    pub first: i64,
}

/// The pieces made, interleaved stereo, and the media's sample frame where they would
/// carry on.
pub struct Stretched {
    pub sound: Vec<f32>,
    pub next: i64,
}

/// Makes a piece for each of `goals` but the last, which says where the piece after them
/// belongs: goals are the media's sample frames that should be heard as the pieces start.
/// `next` is where the piece before would carry on.
pub fn stretch(heard: Heard, mut next: i64, goals: &[i64]) -> Stretched {
    let mut sound = Vec::with_capacity(goals.len().saturating_sub(1) * PIECE * 2);
    for pair in goals.windows(2) {
        let goal = pair[0];
        let to = if pair[1] - goal == PIECE_STEP {
            goal // at normal speed: just as it is
        } else if (next - goal).abs() > LOOSE {
            heard.best_join(next, goal)
        } else {
            next
        };
        heard.crossfade(next, to, &mut sound);
        next = to + PIECE_STEP;
    }
    Stretched { sound, next }
}

impl Heard<'_> {
    /// Both channels at the media's sample frame `n`.
    fn at(&self, n: i64) -> [f64; 2] {
        let frame = usize::try_from(n - self.first).ok().and_then(|i| self.sound.as_chunks::<2>().0.get(i));
        // A damaged file can hold samples that aren't numbers.
        frame.map_or([0.0; 2], |f| f.map(|x| if x.is_nan() { 0.0 } else { f64::from(x) }))
    }

    /// One piece that carries on from `a` and ends up in the sound at `b`.
    fn crossfade(&self, a: i64, b: i64, out: &mut Vec<f32>) {
        for (i, k) in (0..).zip(RISE.iter()) {
            let y = self.at(b + i);
            if a == b {
                out.extend(y.map(|y| y as f32));
            } else {
                let x = self.at(a + i);
                out.extend([0, 1].map(|ch| (x[ch] * (1.0 - k) + y[ch] * k) as f32));
            }
        }
    }

    /// The place near `goal` where the sound is most like the sound at `from`: looked for
    /// in steps of four samples, then exactly.
    fn best_join(&self, from: i64, goal: i64) -> i64 {
        let about = self.most_like(from, goal - REACH, 2 * REACH as usize / 4 + 1, 4);
        self.most_like(from, about - 3, 7, 1)
    }

    /// The first of the places most like the sound at `from`: there are `count`, `step`
    /// apart from `first` on. They are compared by every other `step`th sample.
    fn most_like(&self, from: i64, first: i64, count: usize, step: usize) -> i64 {
        let mono = |start: i64, count: usize, apart: usize| -> Vec<f64> {
            (0..count).map(|i| self.at(start + (i * apart) as i64).iter().sum()).collect()
        };
        let apart = 2 * step;
        let compared = PIECE / apart;
        let x = mono(from, compared, apart);
        // Every other place compares the same samples, only further on. In two rows, each
        // place's samples lie side by side, which is much faster to go through.
        let rows = [0, step as i64].map(|late| mono(first + late, compared + count / 2, apart));
        let mut top = (first, f64::NEG_INFINITY);
        for i in 0..count {
            let [_, size, same] = products(&x, &rows[i % 2][i / 2..][..compared]);
            let score = same / (size + 1e-9).sqrt();
            if score > top.1 {
                top = (first + (i * step) as i64, score);
            }
        }
        top.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: f64 = 48000.0;

    /// Stereo of `seconds` of a tone; the right channel is half as loud.
    fn tone(hz: f64, seconds: f64) -> Vec<f32> {
        let at = |i: usize| (0.5 * (2.0 * PI * hz * i as f64 / RATE).sin()) as f32;
        (0..(seconds * RATE) as usize).flat_map(|i| [at(i), at(i) / 2.0]).collect()
    }

    fn goals(speed: f64, pieces: usize) -> Vec<i64> {
        (0..=pieces).map(|i| (10_000.0 + (i * PIECE) as f64 * speed).round() as i64).collect()
    }

    #[test]
    fn keeps_the_pitch_at_any_speed() {
        let sound = tone(441.0, 6.0);
        let heard = Heard { sound: &sound, first: 0 };
        for speed in [0.5, 0.8, 1.3, 2.0] {
            let s = stretch(heard, 10_000, &goals(speed, 50)).sound;
            assert_eq!(s.len(), 50 * PIECE * 2);
            let left: Vec<f32> = s.iter().step_by(2).copied().collect();
            let rises = left.windows(2).filter(|w| w[0] < 0.0 && w[1] >= 0.0).count();
            assert!(rises.abs_diff(441 * 2) <= 2, "{speed}: {rises} waves in 2 s");
            // No holes or jumps where the pieces join.
            let jump = left.windows(2).fold(0f32, |most, w| most.max((w[1] - w[0]).abs()));
            assert!(jump < 0.031, "{speed}: jumps by {jump}");
            for part in left.chunks(480) {
                assert!(part.iter().any(|x| x.abs() > 0.47), "{speed}: goes quiet");
            }
        }
    }

    #[test]
    fn at_normal_speed_nothing_is_changed() {
        let sound = tone(300.0, 1.0);
        let made = stretch(Heard { sound: &sound, first: 5000 }, 10_000, &goals(1.0, 4));
        assert_eq!(made.sound, sound[2 * 5000..2 * (5000 + 4 * PIECE)]);
        assert_eq!(made.next, 10_000 + 4 * PIECE as i64);
    }

    #[test]
    fn pieces_can_be_made_a_few_at_a_time() {
        let sound = tone(333.0, 4.0);
        let heard = Heard { sound: &sound, first: 0 };
        let goals = goals(1.7, 9);
        let all = stretch(heard, 9_000, &goals);
        let start = stretch(heard, 9_000, &goals[..=4]);
        let rest = stretch(heard, start.next, &goals[4..]);
        assert_eq!([start.sound, rest.sound].concat(), all.sound);
        assert_eq!(rest.next, all.next);
    }

    #[test]
    fn outside_the_sound_is_silence() {
        let made = stretch(Heard { sound: &[f32::NAN; 200], first: 9_000 }, 9_000, &goals(2.0, 3));
        assert!(made.sound.iter().all(|x| *x == 0.0));
        assert_eq!(made.sound.len(), 3 * PIECE * 2);
        assert!(stretch(Heard { sound: &[], first: 0 }, 0, &[]).sound.is_empty());
    }
}
