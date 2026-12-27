//! Mends short damaged stretches of sound (clicks, or tops cut off by a level set too high) by
//! working out what the sound around them would have gone on to do.

use super::frames_mut;
use super::keep::{Keep, Kept};

const BODY: usize = 1024; // samples mended at a time
const SIDE: usize = 384; // more of the sound on either side, to go by
const SPAN: usize = BODY + 2 * SIDE;
const ORDER: usize = 32; // how far back the sound is predicted from
const MOST: usize = 200; // most samples worked out together

/// How the sound follows from itself: see `predictor`.
type Like = [f64; ORDER + 1];
/// Damaged samples, from the first up to the second.
pub type Stretch = (usize, usize);

/// What it remembers, for each ear. What comes out is `BODY + SIDE` samples late, which the app
/// knows as MEND_DELAY (src/app/fx/sound.js).
#[derive(Default)]
pub struct Mender {
    x: [Vec<f64>; 2],
    out: [Vec<f64>; 2],
    n: usize,
}

impl Mender {
    /// `find` lists the damaged stretches; `check(was, now, length)` has the last word on each
    /// mended sample; `flip`: hear only what was changed.
    pub fn run(
        &mut self,
        s: &mut [f32],
        find: impl Fn(&[f64]) -> Vec<Stretch>,
        check: impl Fn(f64, f64, usize) -> f64,
        flip: bool,
    ) {
        self.x.iter_mut().for_each(|x| x.resize(SPAN, 0.0));
        self.out.iter_mut().for_each(|out| out.resize(BODY, 0.0));
        for q in frames_mut(s) {
            for (ch, v) in q.iter_mut().enumerate() {
                self.x[ch][2 * SIDE + self.n] = *v as f64;
                *v = self.out[ch][self.n] as f32;
            }
            self.n += 1;
            if self.n < BODY {
                continue;
            }
            self.n = 0;
            for (x, out) in self.x.iter_mut().zip(&mut self.out) {
                let bad = find(x);
                let y = mended(x, &bad, &check);
                for i in 0..BODY {
                    out[i] = if flip { x[SIDE + i] - y[SIDE + i] } else { y[SIDE + i] };
                }
                x.copy_within(BODY.., 0);
            }
        }
    }
}

impl Kept for Mender {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.x);
        k.one(&mut self.out);
        k.one(&mut self.n);
    }
}

fn mended(x: &[f64], bad: &[Stretch], check: impl Fn(f64, f64, usize) -> f64) -> Vec<f64> {
    let mut y = x.to_vec();
    if bad.is_empty() {
        return y;
    }
    for &(a, b) in bad {
        let (from, to) = (x[a - 1], x[b]);
        for (i, y) in y[a..b].iter_mut().enumerate() {
            *y = from + (to - from) * (i + 1) as f64 / (b - a + 1) as f64;
        }
    }
    let groups = groups(bad);
    // Twice: the second time the first guess helps to know the sound better.
    for _ in 0..2 {
        let Some(like) = predictor(&y) else { return y };
        groups.iter().for_each(|group| solve(&mut y, group, &like));
    }
    for &(a, b) in bad {
        for i in a..b {
            y[i] = check(x[i], y[i], b - a);
        }
    }
    y
}

/// The damaged samples, in groups near enough to lean on each other.
fn groups(bad: &[Stretch]) -> Vec<Vec<usize>> {
    let mut groups: Vec<Vec<usize>> = Vec::new();
    for &(a, b) in bad {
        let joins = groups.last().is_some_and(|g| a - g[g.len() - 1] <= ORDER && g.len() + b - a <= MOST);
        if !joins {
            groups.push(Vec::new());
        }
        if let Some(group) = groups.last_mut() {
            group.extend((a..b).take(MOST - group.len()));
        }
    }
    groups
}

/// Two lists multiplied and added up, four at a time.
fn dot(a: &[f64], b: &[f64]) -> f64 {
    let ((x, x_rest), (y, y_rest)) = (a.as_chunks::<4>(), b.as_chunks::<4>());
    let rest: f64 = x_rest.iter().zip(y_rest).map(|(a, b)| a * b).sum();
    let mut sums = [0.0; 4];
    for (x, y) in x.iter().zip(y) {
        for i in 0..4 {
            sums[i] += x[i] * y[i];
        }
    }
    sums.iter().sum::<f64>() + rest
}

/// How the sound follows from itself: the weights of its last `ORDER` samples, multiplied out
/// with themselves for `solve`. None for silence.
fn predictor(y: &[f64]) -> Option<Like> {
    let mut r: Like = std::array::from_fn(|lag| dot(&y[lag..], &y[..y.len() - lag]));
    if r[0] < 1e-9 {
        return None;
    }
    r[0] *= 1.0 + 1e-6;
    let mut a: Like = [0.0; ORDER + 1];
    a[0] = 1.0;
    let mut left = r[0];
    for i in 1..=ORDER {
        let sum: f64 = (0..i).map(|j| a[j] * r[i - j]).sum();
        let k = -sum / left;
        let was = a;
        for j in 1..=i {
            a[j] = was[j] + k * was[i - j];
        }
        left *= 1.0 - k * k;
    }
    Some(std::array::from_fn(|lag| (0..=ORDER - lag).map(|j| a[j] * a[j + lag]).sum()))
}

/// Picks the samples at places `at` so the sound is as predictable as it can be (least squares,
/// by Cholesky).
fn solve(y: &mut [f64], at: &[usize], like: &Like) {
    let n = at.len();
    let mut l = vec![0.0; n * n];
    let mut v = vec![0.0; n];
    for i in 0..n {
        let near = at[i].saturating_sub(ORDER)..(at[i] + ORDER + 1).min(y.len());
        for j in near.filter(|j| at.binary_search(j).is_err()) {
            v[i] -= like[at[i].abs_diff(j)] * y[j];
        }
        let (above, row) = l.split_at_mut(i * n);
        for j in 0..i {
            let other = &above[j * n..];
            let sum = like.get(at[i] - at[j]).unwrap_or(&0.0) - dot(&row[..j], &other[..j]);
            row[j] = sum / other[j];
        }
        row[i] = (like[0] - dot(&row[..i], &row[..i])).max(1e-12).sqrt();
    }
    for i in 0..n {
        v[i] = (v[i] - dot(&l[i * n..i * n + i], &v[..i])) / l[i * n + i];
    }
    for i in (0..n).rev() {
        for k in i + 1..n {
            v[i] -= l[k * n + i] * v[k];
        }
        v[i] /= l[i * n + i];
    }
    for (place, v) in at.iter().zip(v) {
        y[*place] = v;
    }
}

// ---------- Finding the damage ----------

/// Clicks: sudden bends far sharper than the sound around them, `times` or more.
pub fn find_clicks(x: &[f64], times: f64, longest: f64) -> Vec<Stretch> {
    const BLOCK: usize = 256;
    let mut bend = vec![0.0; x.len()];
    for i in 1..x.len() - 1 {
        bend[i] = (x[i - 1] - 2.0 * x[i] + x[i + 1]).abs();
    }
    let mut found: Vec<Stretch> = Vec::new();
    for from in (0..x.len()).step_by(BLOCK) {
        let mut around = bend[from.saturating_sub(BLOCK)..(from + 2 * BLOCK).min(x.len())].to_vec();
        let middle = around.len() / 2;
        let usual = *around.select_nth_unstable_by(middle, f64::total_cmp).1 * 1.5 + 2e-5;
        let here = from.max(8)..(from + BLOCK).min(x.len() - 8);
        for i in here.filter(|&i| bend[i] >= usual * times) {
            match found.last_mut() {
                Some(last) if i < last.1 + 24 => last.1 = i + 3,
                _ => found.push((i - 2, i + 3)),
            }
        }
    }
    found.retain(|(a, b)| (b - a) as f64 <= longest);
    found
}

/// Stretches at or above `top`, where the wave was cut off.
pub fn find_tops(x: &[f64], top: f64) -> Vec<Stretch> {
    let mut found: Vec<Stretch> = Vec::new();
    for i in (8..x.len() - 8).filter(|&i| x[i].abs() >= top) {
        match found.last_mut() {
            Some(last) if last.1 == i => last.1 += 1,
            _ => found.push((i, i + 1)),
        }
    }
    found
}
