//! Evening out lists of numbers.

use std::collections::VecDeque;

/// How many times as far as it is wide a bell curve counts, to each side.
const REACH: f64 = 3.0;
/// What comes out is so smooth that this many places in every width tell the rest.
const PLACES: f64 = 8.0;

pub fn average(list: &[f64]) -> f64 {
    list.iter().sum::<f64>() / list.len() as f64
}

/// The value at place `at`, evened out by how much each place near it counts (`bell`, from
/// the middle outwards). A straight line is put through what is near, so that the ends of a
/// pan don't lag behind.
fn evened_at(list: &[f64], bell: &[f64], at: usize) -> f64 {
    let reach = bell.len() - 1;
    let [mut s0, mut s1, mut s2, mut t0, mut t1] = [0.0; 5];
    let from = at.saturating_sub(reach);
    for (i, v) in list.iter().enumerate().take(at + reach + 1).skip(from) {
        let (d, w) = (i as f64 - at as f64, bell[i.abs_diff(at)]);
        s0 += w;
        s1 += w * d;
        s2 += w * d * d;
        t0 += w * v;
        t1 += w * d * v;
    }
    let det = s0 * s2 - s1 * s1;
    if det > 1e-9 {
        (s2 * t0 - s1 * t1) / det
    } else {
        list[at]
    }
}

/// All of a list, evened out over `wide` places to each side as a bell curve.
pub fn evened_out(list: &[f64], wide: f64) -> Vec<f64> {
    if wide < 0.3 || list.is_empty() {
        return list.to_vec();
    }
    let reach = ((REACH * wide).ceil() as usize).min(list.len());
    let bell: Vec<f64> = (0..=reach).map(|i| (-0.5 * (i as f64 / wide).powi(2)).exp()).collect();
    let step = ((wide / PLACES) as usize).max(1);
    if step == 1 {
        return (0..list.len()).map(|i| evened_at(list, &bell, i)).collect();
    }
    let known: Vec<f64> = (0..list.len()).step_by(step).map(|i| evened_at(list, &bell, i)).collect();
    let value = |i: usize| {
        let k = i / step;
        // Near the ends there is no place beyond to go by.
        if k < 1 || k + 2 >= known.len() {
            return evened_at(list, &bell, i);
        }
        let [a, b, c, d] = [known[k - 1], known[k], known[k + 1], known[k + 2]];
        let x = i as f64 / step as f64 - k as f64;
        b + x / 2.0 * (c - a + x * (2.0 * a - 5.0 * b + 4.0 * c - d + x * (3.0 * (b - c) + d - a)))
    };
    (0..list.len()).map(value).collect()
}

/// The least of what is within `reach` of each place, and then evened out: never above the
/// list itself.
pub fn gently_below(list: &[u32], reach: usize) -> Vec<f64> {
    let count = list.len();
    let reach = reach.min(count);
    let mut near: VecDeque<usize> = VecDeque::new(); // places still in reach, the least first
    let mut coming = 0;
    let mut sums = vec![0u64];
    for f in 0..count {
        while coming < count.min(f + reach + 1) {
            while near.back().is_some_and(|i| list[*i] >= list[coming]) {
                near.pop_back();
            }
            near.push_back(coming);
            coming += 1;
        }
        while near.front().is_some_and(|i| i + reach < f) {
            near.pop_front();
        }
        sums.push(sums[f] + near.front().map_or(0, |i| u64::from(list[*i])));
    }
    let around = |f: usize| {
        let (from, to) = (f.saturating_sub(reach), count.min(f + reach + 1));
        (sums[to] - sums[from]) as f64 / (to - from) as f64
    };
    (0..count).map(around).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_straight_line_stays_as_it_is() {
        let line: Vec<f64> = (0..500).map(|i| 0.3 * f64::from(i) - 7.0).collect();
        for wide in [0.1, 1.0, 5.0, 40.0, 1e9] {
            for (is, was) in evened_out(&line, wide).iter().zip(&line) {
                assert!((is - was).abs() < 1e-7, "{is} is not {was}");
            }
        }
        assert!(evened_out(&[], 5.0).is_empty());
    }

    #[test]
    fn gently_below_is_never_above() {
        let list: Vec<u32> = (0..200).map(|i| i * 7919 % 8).collect();
        for reach in [0, 1, 5, 1000] {
            let slow = |f: usize| *list[f.saturating_sub(reach)..(f + reach + 1).min(200)].iter().min().unwrap();
            for (f, v) in gently_below(&list, reach).into_iter().enumerate() {
                let near = f.saturating_sub(reach)..(f + reach + 1).min(200);
                let mean = near.clone().map(|i| f64::from(slow(i))).sum::<f64>() / near.len() as f64;
                assert!((v - mean).abs() < 1e-12 && v <= f64::from(list[f]));
            }
        }
    }
}
