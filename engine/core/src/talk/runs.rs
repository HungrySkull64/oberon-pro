//! Stretches with sound in them.

use super::step;

/// From and to, in seconds.
pub type Run = [f64; 2];

/// Seconds of quiet that split what is said in two.
pub const SPLITS: f64 = 0.25;
/// Seconds; anything shorter is a click.
const LEAST_LONG: f64 = 0.08;

/// The numbers from `a` to `b` seconds by size.
pub fn sorted_part(peaks: &[f32], per_second: f64, a: f64, b: f64) -> Vec<f32> {
    let end = step((b * per_second).ceil()).min(peaks.len());
    let mut part = peaks[step((a * per_second).floor()).min(end)..end].to_vec();
    part.sort_unstable_by(f32::total_cmp);
    part
}

/// The one that this share of a sorted list is no louder than; 0 for an empty one.
pub fn at_share(sorted: &[f32], share: f64) -> f64 {
    let last = sorted.len().saturating_sub(1);
    sorted.get((share * last as f64) as usize).map_or(0.0, |v| f64::from(*v))
}

/// Below this the sound counts as quiet. It lies between the room's own noise and the
/// voice, so recordings with a hiss work too.
fn quiet_level(peaks: &[f32], per_second: f64, a: f64, b: f64) -> f64 {
    let part = sorted_part(peaks, per_second, a, b);
    if part.is_empty() {
        return 0.0;
    }
    let [room, voice] = [0.1, 0.9].map(|share| 20.0 * at_share(&part, share).max(1e-5).log10());
    let level = (room + (0.35 * (voice - room)).min(10.0)).max(voice - 35.0);
    10f64.powf(level.min(voice - 12.0) / 20.0)
}

/// Stretches from `a` to `b` seconds with sound in them. Gaps shorter than `join` don't
/// split one, and clicks don't count.
pub fn loud_runs(peaks: &[f32], per_second: f64, a: f64, b: f64, join: f64) -> Vec<Run> {
    let quiet = quiet_level(peaks, per_second, a, b);
    let end = step((b * per_second).floor()).min(peaks.len());
    let mut runs: Vec<Run> = Vec::new();
    for (i, p) in peaks.iter().enumerate().take(end).skip(step((a * per_second).ceil())) {
        if f64::from(*p) <= quiet {
            continue;
        }
        let t = i as f64 / per_second;
        match runs.last_mut() {
            Some(last) if t - last[1] < join => last[1] = t + 1.0 / per_second,
            _ => runs.push([t, t + 1.0 / per_second]),
        }
    }
    runs.retain(|[x, y]| y - x >= LEAST_LONG);
    runs
}

/// Runs that overlap or lie closer than `join`, as one.
pub fn joined(mut runs: Vec<Run>, join: f64) -> Vec<Run> {
    runs.sort_by(|a, b| a[0].total_cmp(&b[0]));
    let mut out: Vec<Run> = Vec::new();
    for [a, b] in runs {
        match out.last_mut() {
            Some(last) if a - last[1] < join => last[1] = last[1].max(b),
            _ => out.push([a, b]),
        }
    }
    out
}
