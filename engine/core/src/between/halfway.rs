//! What moves where at a moment between two frames. The flows say where the pixels of
//! either frame go. Here each is taken along as far as it has come by then, and where
//! several meet, the one that is in front stays.

use super::flow::Flow;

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

/// How well two movements agree that are (x, y) apart. Fast ones may differ by more.
fn agree(x: f32, y: f32, u: f32, v: f32) -> f32 {
    let most = AGREE * AGREE + 0.01 * (u * u + v * v);
    // Falls off the way exp(-x) does, only quicker to work out.
    let falls = 1.0 / (1.0 + (x * x + y * y) / most / 4.0);
    (falls * falls) * (falls * falls)
}

/// Adds up movements that land between pixels.
struct Landed {
    w: usize,
    h: usize,
    u: Vec<f32>,
    v: Vec<f32>,
    much: Vec<f32>,
}

impl Landed {
    fn add(&mut self, (x, y): (f32, f32), (u, v): (f32, f32), much: f32) {
        let (left, top) = (x.floor(), y.floor());
        let (fx, fy) = (x - left, y - top);
        let corners =
            [(0, 0, (1.0 - fx) * (1.0 - fy)), (1, 0, fx * (1.0 - fy)), (0, 1, (1.0 - fx) * fy), (1, 1, fx * fy)];
        for (i, j, share) in corners {
            let (x, y) = (left as i64 + i, top as i64 + j);
            if x < 0 || y < 0 || x >= self.w as i64 || y >= self.h as i64 {
                continue;
            }
            let k = y as usize * self.w + x as usize;
            self.u[k] += share * much * u;
            self.v[k] += share * much * v;
            self.much[k] += share * much;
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

    /// Mixes every pixel with those right beside it, so that single ones don't stand out.
    fn soften(&mut self) {
        for list in [&mut self.u, &mut self.v, &mut self.much] {
            soften(list, self.w, self.h);
        }
    }

    /// Where nothing landed, goes along with what is around it.
    fn fill(&mut self) {
        let (w, h) = (self.w, self.h);
        if w < 2 || h < 2 || self.much.iter().all(|&m| m > HIDDEN / 100.0) {
            return;
        }
        let (hw, hh) = (w.div_ceil(2), h.div_ceil(2));
        let mut half = Landed { w: hw, h: hh, u: vec![0.0; hw * hh], v: vec![0.0; hw * hh], much: vec![0.0; hw * hh] };
        for y in 0..h {
            for x in 0..w {
                let (k, to) = (y * w + x, y / 2 * hw + x / 2);
                half.u[to] += self.u[k];
                half.v[to] += self.v[k];
                half.much[to] += self.much[k];
            }
        }
        half.fill();
        for y in 0..h {
            for x in 0..w {
                let (k, from) = (y * w + x, y / 2 * hw + x / 2);
                if self.much[k] <= HIDDEN / 100.0 && half.much[from] > 0.0 {
                    let much = HIDDEN / half.much[from];
                    (self.u[k], self.v[k], self.much[k]) = (half.u[from] * much, half.v[from] * much, HIDDEN);
                }
            }
        }
    }
}

/// Adds up every value with the eight around it.
fn soften(list: &mut [f32], w: usize, h: usize) {
    let mut across = vec![0.0; w * h];
    for (row, out) in list.chunks_exact(w).zip(across.chunks_exact_mut(w)) {
        for x in 0..w {
            out[x] = row[x.saturating_sub(1)] + row[x] + row[(x + 1).min(w - 1)];
        }
    }
    for y in 0..h {
        let (up, down) = (y.saturating_sub(1) * w, (y + 1).min(h - 1) * w);
        for x in 0..w {
            list[y * w + x] = across[up + x] + across[y * w + x] + across[down + x];
        }
    }
}

impl Halfway {
    pub fn new(there: &Flow, back: &Flow, at: f32) -> Halfway {
        let (w, h) = (there.w, there.h);
        let none = || vec![0.0; w * h];
        let mut landed = Landed { w, h, u: none(), v: none(), much: none() };
        landed.take(there, &sure(there, back), at, 1.0);
        landed.take(back, &sure(back, there), 1.0 - at, -1.0);
        landed.fill();
        landed.soften();
        let mut second = Vec::with_capacity(w * h);
        for y in 0..h {
            for x in 0..w {
                let k = y * w + x;
                let much = landed.much[k].max(f32::MIN_POSITIVE);
                let (u, v) = (landed.u[k] / much, landed.v[k] / much);
                (landed.u[k], landed.v[k]) = (u, v);
                // A frame shows it only if what is there goes the same way.
                let [au, av] = there.at(x as f32 - at * u, y as f32 - at * v);
                let [bu, bv] = back.at(x as f32 + (1.0 - at) * u, y as f32 + (1.0 - at) * v);
                let a = (1.0 - at) * (agree(au - u, av - v, u, v) + UNSEEN);
                let b = at * (agree(bu + u, bv + v, u, v) + UNSEEN);
                second.push(b / (a + b));
            }
        }
        Halfway { at, w, h, u: landed.u, v: landed.v, second }
    }
}
