//! What moves where at a moment between two frames. The flows say where the pixels of
//! either frame go. Here each is taken along as far as it has come by then, and where
//! several meet, the one that is in front stays.

use super::flow::Flow;
use super::quick::quick;

/// Two flows that say the opposite within this many pixels are of the same thing.
const AGREE: f32 = 1.0;
/// Pixels whose flows don't agree are hidden in the other frame: they count this little
/// where they meet others.
const HIDDEN: f32 = 0.01;
/// What is seen in neither frame is still mixed from both.
const UNSEEN: f32 = 1e-3;

/// For every pixel of that moment: its movement from the first frame to the second, and how
/// much of what it looks like comes from the second.
pub struct Halfway {
    pub at: f32,
    pub w: usize,
    pub h: usize,
    pub u: Vec<f32>,
    pub v: Vec<f32>,
    pub second: Vec<f32>,
}

quick! {
/// 1 where a pixel's movement is confirmed by the one it goes to, towards 0 where not.
fn sure(there: &Flow, back: &Flow) -> Vec<f32> {
    let mut out = Vec::with_capacity(there.u.len());
    for y in 0..there.h {
        for x in 0..there.w {
            let k = y * there.w + x;
            let (u, v) = (there.u[k], there.v[k]);
            let [bu, bv] = back.at(x as f32 + u, y as f32 + v);
            out.push(agree(u + bu, v + bv, u, v));
        }
    }
    out
}
}

/// How well two movements agree that are (x, y) apart. Fast ones may differ by more.
#[inline(always)]
fn agree(x: f32, y: f32, u: f32, v: f32) -> f32 {
    let most = AGREE * AGREE + 0.01 * (u * u + v * v);
    // Falls off the way exp(-x) does, only quicker to work out.
    let falls = 1.0 / (1.0 + (x * x + y * y) / most / 4.0);
    (falls * falls) * (falls * falls)
}

/// Right, down, how much they count, and nothing: four at once are as quick as one.
type Sum = [f32; 4];

/// Adds up movements that land between pixels.
struct Landed {
    w: usize,
    h: usize,
    sums: Vec<Sum>,
}

#[inline(always)]
fn add(to: &mut Sum, sum: &Sum, much: f32) {
    for (to, v) in to.iter_mut().zip(sum) {
        *to += v * much;
    }
}

impl Landed {
    fn nothing(w: usize, h: usize) -> Landed {
        Landed { w, h, sums: vec![[0.0; 4]; w * h] }
    }

    #[inline(always)]
    fn add(&mut self, (x, y): (f32, f32), (u, v): (f32, f32), much: f32) {
        let (left, top) = (x.floor(), y.floor());
        let (fx, fy) = (x - left, y - top);
        let sum = [much * u, much * v, much, 0.0];
        let corners =
            [(0, 0, (1.0 - fx) * (1.0 - fy)), (1, 0, fx * (1.0 - fy)), (0, 1, (1.0 - fx) * fy), (1, 1, fx * fy)];
        let (left, top) = (left as i32, top as i32);
        for (i, j, share) in corners {
            let (x, y) = (left + i, top + j);
            if x >= 0 && y >= 0 && x < self.w as i32 && y < self.h as i32 {
                add(&mut self.sums[y as usize * self.w + x as usize], &sum, share);
            }
        }
    }

    /// Takes every pixel of a frame along, `part` of the way. `way`: -1 if its flow goes
    /// from the second frame to the first.
    fn take(&mut self, flow: &Flow, sure: &[f32], part: f32, way: f32) {
        for y in 0..self.h {
            for x in 0..self.w {
                let k = y * self.w + x;
                let (u, v) = (flow.u[k], flow.v[k]);
                // The nearer frame knows better.
                let much = (HIDDEN + sure[k]) * (1.0 - part + 0.01);
                self.add((x as f32 + part * u, y as f32 + part * v), (way * u, way * v), much);
            }
        }
    }

    /// Mixes every pixel with the eight around it, so that single ones don't stand out.
    fn soften(&mut self) {
        let (w, h) = (self.w, self.h);
        let mut across = vec![[0.0; 4]; w * h];
        for (row, out) in self.sums.chunks_exact(w).zip(across.chunks_exact_mut(w)) {
            for x in 0..w {
                let (left, here, right) = (&row[x.saturating_sub(1)], &row[x], &row[(x + 1).min(w - 1)]);
                out[x] = std::array::from_fn(|c| left[c] + here[c] + right[c]);
            }
        }
        for (y, out) in self.sums.chunks_exact_mut(w).enumerate() {
            let (up, here, down) = (y.saturating_sub(1) * w, y * w, (y + 1).min(h - 1) * w);
            let (up, here, down) = (&across[up..up + w], &across[here..here + w], &across[down..down + w]);
            for x in 0..w {
                out[x] = std::array::from_fn(|c| up[x][c] + here[x][c] + down[x][c]);
            }
        }
    }

    /// Where nothing landed, goes along with what is around it.
    fn fill(&mut self) {
        let (w, h) = (self.w, self.h);
        if w < 2 || h < 2 || self.sums.iter().all(|s| s[2] > HIDDEN / 100.0) {
            return;
        }
        let hw = w.div_ceil(2);
        let mut half = Landed::nothing(hw, h.div_ceil(2));
        for y in 0..h {
            for x in 0..w {
                add(&mut half.sums[y / 2 * hw + x / 2], &self.sums[y * w + x], 1.0);
            }
        }
        half.fill();
        for y in 0..h {
            for x in 0..w {
                let (sum, from) = (&mut self.sums[y * w + x], &half.sums[y / 2 * hw + x / 2]);
                if sum[2] <= HIDDEN / 100.0 && from[2] > 0.0 {
                    *sum = from.map(|v| v * HIDDEN / from[2]);
                }
            }
        }
    }
}

/// How sure the movement of each pixel of either frame is, for any moment between them.
pub struct Sure {
    there: Vec<f32>,
    back: Vec<f32>,
}

impl Sure {
    pub fn new(there: &Flow, back: &Flow) -> Sure {
        Sure { there: sure(there, back), back: sure(back, there) }
    }
}

impl Halfway {
    pub fn new(there: &Flow, back: &Flow, sure: &Sure, at: f32) -> Halfway {
        let (w, h) = (there.w, there.h);
        let mut landed = Landed::nothing(w, h);
        landed.take(there, &sure.there, at, 1.0);
        landed.take(back, &sure.back, 1.0 - at, -1.0);
        landed.fill();
        landed.soften();
        let (u, v, second) = looks(there, back, &landed.sums, at);
        Halfway { at, w, h, u, v, second }
    }
}

quick! {
/// For every pixel, its movement and how much comes from the second frame.
fn looks(there: &Flow, back: &Flow, sums: &[Sum], at: f32) -> (Vec<f32>, Vec<f32>, Vec<f32>) {
    let (mut us, mut vs, mut seconds) = (vec![0.0; sums.len()], vec![0.0; sums.len()], vec![0.0; sums.len()]);
    for (k, &[u, v, much, _]) in sums.iter().enumerate() {
        let (x, y) = ((k % there.w) as f32, (k / there.w) as f32);
        let much = much.max(f32::MIN_POSITIVE);
        let (u, v) = (u / much, v / much);
        // A frame shows it only if what is there goes the same way.
        let [au, av] = there.at(x - at * u, y - at * v);
        let [bu, bv] = back.at(x + (1.0 - at) * u, y + (1.0 - at) * v);
        let a = (1.0 - at) * (agree(au - u, av - v, u, v) + UNSEEN);
        let b = at * (agree(bu + u, bv + v, u, v) + UNSEEN);
        (us[k], vs[k], seconds[k]) = (u, v, b / (a + b));
    }
    (us, vs, seconds)
}
}
