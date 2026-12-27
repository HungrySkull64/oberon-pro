//! Small steps on single samples that many effects take. Sums are done in f64 and rounded
//! once, when the sample is put back.

use super::RATE;

/// Makes a sample `g` times as loud.
pub fn scale(x: &mut f32, g: f64) {
    *x = (*x as f64 * g) as f32;
}

pub fn add(x: &mut f32, more: f64) {
    *x = (*x as f64 + more) as f32;
}

/// Moves a sample towards `wet`: `mix` is 0 for none of it, 1 for only that.
pub fn blend(x: &mut f32, wet: f64, mix: f64) {
    let dry = *x as f64;
    *x = (dry + (wet - dry) * mix) as f32;
}

/// What both ears hear, as one.
pub fn middle(q: &[f32; 2]) -> f64 {
    (q[0] as f64 + q[1] as f64) / 2.0
}

/// The time of each sample frame of a piece that starts at `t`.
pub fn times(t: f64) -> impl Iterator<Item = f64> {
    (0..).map(move |i| t + i as f64 / RATE)
}

/// The number of a piece's first sample frame, counted from the start of the media.
pub fn first_frame(t: f64) -> i64 {
    (t * RATE + 0.5).floor() as i64
}
