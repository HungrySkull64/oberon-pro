//! Makes a rough flow exact and even: what is in the picture should look the same where it
//! went, and pixels beside each other should go the same way, except at the edges of things
//! (the way of Brox and others: many small steps towards the best of both).

use super::flow::Flow;
use super::gray::{sample, Level};

/// Steps for each size of the picture. Comparing again after them takes long and hardly helps.
const STEPS: usize = 5;
/// Goes a little further than each step says, which gets there sooner.
const FURTHER: f32 = 1.6;
/// How much it counts that gray values stay the same, that their changes do, and that
/// pixels beside each other go the same way.
const SAME: f32 = 5.0;
const SAME_CHANGES: f32 = 10.0;
const EVEN: f32 = 20.0;
/// Keep what is divided by from being nothing.
const LEAST: f32 = 1e-3;
const PLAIN: f32 = 0.01;

/// For each pixel, two equations for how much further it goes: `xx u + xy v = x` and
/// `xy u + yy v = y`.
struct Equations {
    xx: Vec<f32>,
    xy: Vec<f32>,
    yy: Vec<f32>,
    x: Vec<f32>,
    y: Vec<f32>,
}

/// How strongly each pixel is tied to the one on its right, and to the one below.
struct Ties {
    right: Vec<f32>,
    down: Vec<f32>,
}

pub fn refine(a: &Level, b: &Level, flow: &mut Flow) {
    let equations = compare(a, b, flow);
    let ties = ties(flow);
    solve(&equations, &ties, flow);
}

/// One thing that should stay the same: `z` is how much it changed, and `x` and `y` how much
/// it changes on the way right and down.
#[derive(Clone, Copy)]
struct Change {
    x: f32,
    y: f32,
    z: f32,
}

impl Change {
    /// How much it counts: less in places where it changes a lot anyway.
    fn scale(self) -> f32 {
        1.0 / (self.x * self.x + self.y * self.y + PLAIN)
    }
}

fn compare(a: &Level, b: &Level, flow: &Flow) -> Equations {
    let (w, h) = a.size();
    // The other picture, as it is where everything went.
    let mut there = Level { w, h, v: vec![0.0; w * h], dx: vec![0.0; w * h], dy: vec![0.0; w * h] };
    for y in 0..h {
        for x in 0..w {
            let k = y * w + x;
            [there.v[k], there.dx[k], there.dy[k]] =
                sample([&b.v, &b.dx, &b.dy], b.size(), x as f32 + flow.u[k], y as f32 + flow.v[k]);
        }
    }
    let both = |a: &[f32], b: &[f32]| a.iter().zip(b).map(|(a, b)| (a + b) / 2.0).collect::<Vec<f32>>();
    let (dx, dy) = (both(&a.dx, &there.dx), both(&a.dy, &there.dy));
    let none = || vec![0.0; w * h];
    let mut out = Equations { xx: none(), xy: none(), yy: none(), x: none(), y: none() };
    for y in 0..h {
        let (up, down) = (y.saturating_sub(1) * w, (y + 1).min(h - 1) * w);
        for x in 0..w {
            let k = y * w + x;
            let (left, right) = (y * w + x.saturating_sub(1), y * w + (x + 1).min(w - 1));
            // Out of the picture there is nothing to compare with.
            let (to_x, to_y) = (x as f32 + flow.u[k], y as f32 + flow.v[k]);
            if to_x < 0.0 || to_y < 0.0 || to_x > (w - 1) as f32 || to_y > (h - 1) as f32 {
                continue;
            }
            let value = Change { x: dx[k], y: dy[k], z: there.v[k] - a.v[k] };
            let cross = (dx[down + x] - dx[up + x]) / 2.0;
            let across = Change { x: (dx[right] - dx[left]) / 2.0, y: cross, z: there.dx[k] - a.dx[k] };
            let along = Change { x: cross, y: (dy[down + x] - dy[up + x]) / 2.0, z: there.dy[k] - a.dy[k] };
            let (s, sx, sy) = (value.scale(), across.scale(), along.scale());
            // What is very different is probably hidden there: it shouldn't pull too hard.
            let much = SAME / (value.z * value.z * s + LEAST).sqrt() * s;
            let changes = SAME_CHANGES / (across.z * across.z * sx + along.z * along.z * sy + LEAST).sqrt();
            for (c, much) in [(value, much), (across, changes * sx), (along, changes * sy)] {
                out.xx[k] += much * c.x * c.x;
                out.xy[k] += much * c.x * c.y;
                out.yy[k] += much * c.y * c.y;
                out.x[k] -= much * c.x * c.z;
                out.y[k] -= much * c.y * c.z;
            }
        }
    }
    out
}

fn ties(flow: &Flow) -> Ties {
    let (w, h) = (flow.w, flow.h);
    let loose: Vec<f32> = (0..w * h)
        .map(|k| {
            let right = if k % w + 1 < w { k + 1 } else { k };
            let down = if k + w < w * h { k + w } else { k };
            let (ux, vx) = (flow.u[right] - flow.u[k], flow.v[right] - flow.v[k]);
            let (uy, vy) = (flow.u[down] - flow.u[k], flow.v[down] - flow.v[k]);
            EVEN / (ux * ux + vx * vx + uy * uy + vy * vy + LEAST).sqrt()
        })
        .collect();
    let mut ties = Ties { right: vec![0.0; w * h], down: vec![0.0; w * h] };
    for y in 0..h {
        for x in 0..w {
            let k = y * w + x;
            if x + 1 < w {
                ties.right[k] = (loose[k] + loose[k + 1]) / 2.0;
            }
            if y + 1 < h {
                ties.down[k] = (loose[k] + loose[k + w]) / 2.0;
            }
        }
    }
    ties
}

/// Moves every pixel towards what its equations and its neighbours say, a few times.
fn solve(e: &Equations, ties: &Ties, flow: &mut Flow) {
    let (w, h) = (flow.w, flow.h);
    let (was_u, was_v) = (flow.u.clone(), flow.v.clone());
    for _ in 0..STEPS {
        for y in 0..h {
            for x in 0..w {
                let k = y * w + x;
                let (mut u, mut v, mut total) = (0.0, 0.0, 0.0);
                let mut pull = |from: usize, tie: f32| {
                    u += tie * flow.u[from];
                    v += tie * flow.v[from];
                    total += tie;
                };
                if x > 0 {
                    pull(k - 1, ties.right[k - 1]);
                }
                if x + 1 < w {
                    pull(k + 1, ties.right[k]);
                }
                if y > 0 {
                    pull(k - w, ties.down[k - w]);
                }
                if y + 1 < h {
                    pull(k + w, ties.down[k]);
                }
                // The equations are for the step from where the pixel was.
                let (xx, yy) = (e.xx[k] + total, e.yy[k] + total);
                let right = e.x[k] + u - total * was_u[k];
                let down = e.y[k] + v - total * was_v[k];
                let det = xx * yy - e.xy[k] * e.xy[k];
                let to_u = was_u[k] + (yy * right - e.xy[k] * down) / det;
                let to_v = was_v[k] + (xx * down - e.xy[k] * right) / det;
                flow.u[k] += FURTHER * (to_u - flow.u[k]);
                flow.v[k] += FURTHER * (to_v - flow.v[k]);
            }
        }
    }
}
