//! Who is talking when.

use super::runs::{joined, loud_runs, Run};
use super::{step, Layer, Voice};

/// Of the one talking (-8 dB): as loud as this is talking too.
const CLOSE_BY: f64 = 0.4;
/// Seconds of quiet that don't end someone's turn.
const TALK_JOIN: f64 = 0.6;
const TALK_LEAST: f64 = 0.12;
/// Seconds of quiet between two sounds of one word.
const WORD_JOIN: f64 = 0.05;
/// Seconds to each side that say how loud a moment is.
const NEAR: f64 = 0.1;

/// When the people of the layers `own` talk, in that order. A voice that only leaks in from
/// the next chair is much quieter than that person's own.
pub fn turns(layers: &[Layer], voices: &[Voice], own: &[usize], per_second: f64) -> Vec<Vec<Run>> {
    let near = step((per_second * NEAR).round());
    let level = |&i: &usize| -> Vec<f32> {
        widest(layers[i].peaks, near).into_iter().map(|p| (f64::from(p) / voices[i].loud) as f32).collect()
    };
    let levels: Vec<Vec<f32>> = own.iter().map(level).collect();
    let mut most = vec![0f32; levels.iter().map(Vec::len).max().unwrap_or(0)];
    for list in &levels {
        most.iter_mut().zip(list).for_each(|(m, v)| *m = m.max(*v));
    }
    let talks = |mine: &[f32], i: usize| f64::from(mine[i]) >= f64::from(most[i]) * CLOSE_BY;
    let own_runs = |(&i, mine): (&usize, &Vec<f32>)| {
        let l = &layers[i];
        let mut runs: Vec<Run> = Vec::new();
        for [a, b] in loud_runs(l.peaks, per_second, l.from, l.to, WORD_JOIN) {
            let place = |t: f64| step((t * per_second).round()).min(mine.len());
            let mut last = None; // the step before, if it was in the run
            for k in (place(a)..place(b)).filter(|k| talks(mine, *k)) {
                let to = (k + 1) as f64 / per_second;
                match runs.last_mut().filter(|_| last.is_some_and(|n| n + 1 == k)) {
                    Some(run) => run[1] = to,
                    None => runs.push([k as f64 / per_second, to]),
                }
                last = Some(k);
            }
        }
        let mut turns = joined(runs, TALK_JOIN);
        turns.retain(|[a, b]| b - a > TALK_LEAST);
        turns
    };
    own.iter().zip(&levels).map(own_runs).collect()
}

/// The loudest within `near` steps of each.
fn widest(peaks: &[f32], near: usize) -> Vec<f32> {
    // The loudest so far in blocks as long as the reach, from the left and from the right:
    // any reach is the end of one block and the start of the next.
    let wide = 2 * near + 1;
    let padded = |i: usize| i.checked_sub(near).and_then(|k| peaks.get(k)).map_or(0.0, |p| p.max(0.0));
    let count = peaks.len() + 2 * near;
    let mut ahead: Vec<f32> = (0..count).map(padded).collect();
    let mut back = ahead.clone();
    for i in 1..count {
        if !i.is_multiple_of(wide) {
            ahead[i] = ahead[i].max(ahead[i - 1]);
        }
        let k = count - 1 - i;
        if !(k + 1).is_multiple_of(wide) {
            back[k] = back[k].max(back[k + 1]);
        }
    }
    (0..peaks.len()).map(|i| back[i].max(ahead[i + wide - 1])).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_loudest_nearby_is_found_everywhere() {
        let peaks: Vec<f32> = (0..200).map(|i| ((i * 7919) % 101) as f32).collect();
        for near in [0, 1, 3, 10] {
            for (i, v) in widest(&peaks, near).into_iter().enumerate() {
                let around = &peaks[i.saturating_sub(near)..(i + near + 1).min(peaks.len())];
                assert_eq!(v, around.iter().copied().fold(0.0, f32::max), "{i} within {near}");
            }
        }
        assert!(widest(&[], 10).is_empty());
    }
}
