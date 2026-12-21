//! Timeline time.
//!
//! Time is kept as whole ticks so edits never drift. One tick is
//! 1/705,600,000 of a second, which every common frame rate (23.976 up to 120)
//! and audio rate (44.1, 48 and 96 kHz) divides evenly.

pub const TICKS_PER_SECOND: i64 = 705_600_000;

/// A frame rate as a fraction, such as 30000/1001 for 29.97.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rate {
    pub num: i64,
    pub den: i64,
}

impl Rate {
    pub fn new(num: i64, den: i64) -> Option<Rate> {
        (num > 0 && den > 0).then_some(Rate { num, den })
    }

    /// Ticks at the start of `frame`.
    pub fn frame_to_ticks(self, frame: i64) -> i64 {
        (frame as i128 * TICKS_PER_SECOND as i128 * self.den as i128 / self.num as i128) as i64
    }

    /// The frame showing at `ticks` (rounds down, also for negative times).
    pub fn ticks_to_frame(self, ticks: i64) -> i64 {
        (ticks as i128 * self.num as i128).div_euclid(TICKS_PER_SECOND as i128 * self.den as i128) as i64
    }

    /// Start of `frame` in seconds.
    pub fn frame_seconds(self, frame: i64) -> f64 {
        frame as f64 * self.den as f64 / self.num as f64
    }

    pub fn fps(self) -> f64 {
        self.num as f64 / self.den as f64
    }
}

/// Seconds to the nearest tick.
pub fn seconds_to_ticks(seconds: f64) -> i64 {
    (seconds * TICKS_PER_SECOND as f64).round() as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATES: [(i64, i64); 9] =
        [(24000, 1001), (24, 1), (25, 1), (30000, 1001), (30, 1), (50, 1), (60000, 1001), (60, 1), (120, 1)];

    #[test]
    fn common_rates_divide_evenly() {
        for (num, den) in RATES {
            assert_eq!((TICKS_PER_SECOND * den) % num, 0, "{num}/{den}");
        }
        for hz in [44_100, 48_000, 96_000] {
            assert_eq!(TICKS_PER_SECOND % hz, 0, "{hz}");
        }
    }

    #[test]
    fn frames_round_trip() {
        for (num, den) in RATES {
            let rate = Rate::new(num, den).unwrap();
            for frame in [-5, 0, 1, 29, 30, 1_000_000] {
                assert_eq!(rate.ticks_to_frame(rate.frame_to_ticks(frame)), frame);
                assert_eq!(rate.ticks_to_frame(rate.frame_to_ticks(frame + 1) - 1), frame);
            }
        }
    }

    #[test]
    fn rejects_bad_rates() {
        assert!(Rate::new(0, 1).is_none());
        assert!(Rate::new(30, 0).is_none());
    }
}
