//! Makes a rough flow exact and even: what is in the picture should look the same where it
//! went, and pixels beside each other should go the same way, except at the edges of things
//! (the way of Brox and others: many small steps towards the best of both).

use super::flow::Flow;
use super::gray::{sample, Level};
use super::quick::quick;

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
    solve(equations, &ties, flow);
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
    #[inline(always)]
    fn scale(self) -> f32 {
        1.0 / (self.x * self.x + self.y * self.y + PLAIN)
    }
}

/// How much a row of numbers changes to the right.
#[inline(always)]
fn slopes(row: &[f32], out: &mut [f32]) {
    let w = row.len();
    for ((out, left), right) in out[1..w - 1].iter_mut().zip(row).zip(&row[2..]) {
        *out = (right - left) / 2.0;
    }
    (out[0], out[w - 1]) = ((row[1] - row[0]) / 2.0, (row[w - 1] - row[w - 2]) / 2.0);
}

quick! {
fn compare(a: &Level, b: &Level, flow: &Flow) -> Equations {
    let (w, h) = a.size();
    let none = || vec![0.0f32; w * h];
    // The other picture, as it is where everything went, and the slopes of both together.
    let (mut there, mut there_dx, mut there_dy) = (none(), none(), none());
    let (mut dx, mut dy) = (none(), none());
    for y in 0..h {
        for x in 0..w {
            let k = y * w + x;
            [there[k], there_dx[k], there_dy[k]] =
                sample([&b.v, &b.dx, &b.dy], (w, h), x as f32 + flow.u[k], y as f32 + flow.v[k]);
        }
    }
    for k in 0..w * h {
        dx[k] = (a.dx[k] + there_dx[k]) / 2.0;
        dy[k] = (a.dy[k] + there_dy[k]) / 2.0;
    }
    let mut out = Equations { xx: none(), xy: none(), yy: none(), x: none(), y: none() };
    let mut dxx = vec![0.0f32; w];
    let (most_x, most_y) = ((w - 1) as f32, (h - 1) as f32);
    for y in 0..h {
        let row = y * w..(y + 1) * w;
        let (up, down) = (y.saturating_sub(1) * w, (y + 1).min(h - 1) * w);
        slopes(&dx[row.clone()], &mut dxx);
        // Every list cut to the row, so that several pixels are worked out at once.
        let (dx_up, dx_down) = (&dx[up..up + w], &dx[down..down + w]);
        let (dy_up, dy_down) = (&dy[up..up + w], &dy[down..down + w]);
        let (dx, dy, u, v) = (&dx[row.clone()], &dy[row.clone()], &flow.u[row.clone()], &flow.v[row.clone()]);
        let (there, there_dx, there_dy) = (&there[row.clone()], &there_dx[row.clone()], &there_dy[row.clone()]);
        let (here, here_dx, here_dy) = (&a.v[row.clone()], &a.dx[row.clone()], &a.dy[row.clone()]);
        let dxx = &dxx[..w];
        let (xx, xy, yy) = (&mut out.xx[row.clone()], &mut out.xy[row.clone()], &mut out.yy[row.clone()]);
        let (to_right, to_below) = (&mut out.x[row.clone()], &mut out.y[row.clone()]);
        for x in 0..w {
            // Out of the picture there is nothing to compare with.
            let (to_x, to_y) = (x as f32 + u[x], y as f32 + v[x]);
            let is_inside = (to_x >= 0.0) & (to_y >= 0.0) & (to_x <= most_x) & (to_y <= most_y);
            let counts = if is_inside { 1.0 } else { 0.0 };
            let value = Change { x: dx[x], y: dy[x], z: there[x] - here[x] };
            let cross = (dx_down[x] - dx_up[x]) / 2.0;
            let across = Change { x: dxx[x], y: cross, z: there_dx[x] - here_dx[x] };
            let along = Change { x: cross, y: (dy_down[x] - dy_up[x]) / 2.0, z: there_dy[x] - here_dy[x] };
            let (s, sx, sy) = (value.scale(), across.scale(), along.scale());
            // What is very different is probably hidden there: it shouldn't pull too hard.
            let much = counts * SAME / (value.z * value.z * s + LEAST).sqrt() * s;
            let changes = counts * SAME_CHANGES / (across.z * across.z * sx + along.z * along.z * sy + LEAST).sqrt();
            let (sx, sy) = (changes * sx, changes * sy);
            xx[x] = much * value.x * value.x + sx * across.x * across.x + sy * along.x * along.x;
            xy[x] = much * value.x * value.y + sx * across.x * across.y + sy * along.x * along.y;
            yy[x] = much * value.y * value.y + sx * across.y * across.y + sy * along.y * along.y;
            to_right[x] = -(much * value.x * value.z + sx * across.x * across.z + sy * along.x * along.z);
            to_below[x] = -(much * value.y * value.z + sx * across.y * across.z + sy * along.y * along.z);
        }
    }
    out
}
}

quick! {
fn ties(flow: &Flow) -> Ties {
    let (w, h) = (flow.w, flow.h);
    let mut loose = vec![0.0f32; w * h];
    for y in 0..h {
        let (row, down) = (y * w, (y + 1).min(h - 1) * w);
        let (u, v) = (&flow.u[row..row + w], &flow.v[row..row + w]);
        let (u_down, v_down) = (&flow.u[down..down + w], &flow.v[down..down + w]);
        let even = |ux: f32, vx: f32, uy: f32, vy: f32| EVEN / (ux * ux + vx * vx + uy * uy + vy * vy + LEAST).sqrt();
        let out = &mut loose[row..row + w];
        for x in 0..w - 1 {
            out[x] = even(u[x + 1] - u[x], v[x + 1] - v[x], u_down[x] - u[x], v_down[x] - v[x]);
        }
        out[w - 1] = even(0.0, 0.0, u_down[w - 1] - u[w - 1], v_down[w - 1] - v[w - 1]);
    }
    // None to the right of the last in a row, and none below the last row.
    let mut ties = Ties { right: vec![0.0; w * h], down: vec![0.0; w * h] };
    for (out, row) in ties.right.chunks_exact_mut(w).zip(loose.chunks_exact(w)) {
        for x in 0..w - 1 {
            out[x] = (row[x] + row[x + 1]) / 2.0;
        }
    }
    for (out, (a, b)) in ties.down.iter_mut().zip(loose.iter().zip(&loose[w..])) {
        *out = (a + b) / 2.0;
    }
    ties
}
}

/// For each pixel, how far it goes by itself (`x`, `y`), and how much of where the ones around
/// it go is added (`xx`, `xy`, `yy`).
struct Solved {
    xx: Vec<f32>,
    xy: Vec<f32>,
    yy: Vec<f32>,
    x: Vec<f32>,
    y: Vec<f32>,
}

/// A list with a row of nothing above it and one below, so that every pixel has neighbours.
/// Those beyond the sides are in the next row, and have no tie.
fn framed(list: &[f32], w: usize) -> Vec<f32> {
    let mut out = vec![0.0; list.len() + 2 * w];
    out[w..w + list.len()].copy_from_slice(list);
    out
}

/// A row of `w` in a framed list that starts at `k`, and the same of those around it: on the
/// left, on the right, above and below.
#[inline(always)]
fn around(list: &[f32], k: usize, w: usize) -> [&[f32]; 4] {
    [k - 1, k + 1, k - w, k + w].map(|k| &list[k..k + w])
}

/// The ties of a row to those around it, in the same order.
#[inline(always)]
fn ties_around<'a>(right: &'a [f32], down: &'a [f32], k: usize, w: usize) -> [&'a [f32]; 4] {
    [&right[k - 1..k - 1 + w], &right[k..k + w], &down[k - w..k], &down[k..k + w]]
}

quick! {
/// Solves the two equations of each pixel for its step from where it is, as far as that goes
/// without knowing the steps of those around it.
fn prepare(e: Equations, right: &[f32], down: &[f32], flow: &Flow) -> Solved {
    let (w, h) = (flow.w, flow.h);
    let (u, v) = (framed(&flow.u, w), framed(&flow.v, w));
    let Equations { mut xx, mut xy, mut yy, mut x, mut y } = e;
    for n in 0..h {
        let (row, k) = (n * w..(n + 1) * w, (n + 1) * w);
        let [t0, t1, t2, t3] = ties_around(right, down, k, w);
        let ([u0, u1, u2, u3], [v0, v1, v2, v3]) = (around(&u, k, w), around(&v, k, w));
        let (u, v) = (&u[k..k + w], &v[k..k + w]);
        let (xx, xy, yy) = (&mut xx[row.clone()], &mut xy[row.clone()], &mut yy[row.clone()]);
        let (x, y) = (&mut x[row.clone()], &mut y[row]);
        for i in 0..w {
            let total = t0[i] + t1[i] + t2[i] + t3[i];
            let to_u = x[i] + t0[i] * u0[i] + t1[i] * u1[i] + t2[i] * u2[i] + t3[i] * u3[i] - total * u[i];
            let to_v = y[i] + t0[i] * v0[i] + t1[i] * v1[i] + t2[i] * v2[i] + t3[i] * v3[i] - total * v[i];
            let (a, b, c) = (xx[i] + total, xy[i], yy[i] + total);
            let part = 1.0 / (a * c - b * b);
            (xx[i], xy[i], yy[i]) = (c * part, -b * part, a * part);
            (x[i], y[i]) = (xx[i] * to_u + xy[i] * to_v, xy[i] * to_u + yy[i] * to_v);
        }
    }
    Solved { xx, xy, yy, x, y }
}
}

quick! {
/// Moves every pixel towards what its equations and its neighbours say, a few times. Like on
/// a chessboard, first the white ones move and then the black ones: those of one color don't
/// depend on each other, so several can move at once.
fn solve(equations: Equations, ties: &Ties, flow: &mut Flow) {
    let (w, h) = (flow.w, flow.h);
    let (right, down) = (framed(&ties.right, w), framed(&ties.down, w));
    let solved = prepare(equations, &right, &down, flow);
    let (mut u, mut v) = (vec![0.0f32; (h + 2) * w], vec![0.0f32; (h + 2) * w]);
    let (mut step_u, mut step_v) = (vec![0.0f32; w], vec![0.0f32; w]);
    let turns: Vec<f32> = (0..w + 1).map(|i| if i % 2 == 0 { FURTHER } else { 0.0 }).collect();
    for turn in 0..2 * STEPS {
        for n in 0..h {
            let (row, k) = (n * w..(n + 1) * w, (n + 1) * w);
            let [t0, t1, t2, t3] = ties_around(&right, &down, k, w);
            let ([u0, u1, u2, u3], [v0, v1, v2, v3]) = (around(&u, k, w), around(&v, k, w));
            let (is_u, is_v) = (&u[k..k + w], &v[k..k + w]);
            let (xx, xy, yy) = (&solved.xx[row.clone()], &solved.xy[row.clone()], &solved.yy[row.clone()]);
            let (x, y) = (&solved.x[row.clone()], &solved.y[row]);
            let (step_u, step_v) = (&mut step_u[..w], &mut step_v[..w]);
            let moves = &turns[(turn + n) % 2..][..w];
            for i in 0..w {
                let to_u = t0[i] * u0[i] + t1[i] * u1[i] + t2[i] * u2[i] + t3[i] * u3[i];
                let to_v = t0[i] * v0[i] + t1[i] * v1[i] + t2[i] * v2[i] + t3[i] * v3[i];
                step_u[i] = moves[i] * (x[i] + xx[i] * to_u + xy[i] * to_v - is_u[i]);
                step_v[i] = moves[i] * (y[i] + xy[i] * to_u + yy[i] * to_v - is_v[i]);
            }
            add(&mut u[k..k + w], step_u);
            add(&mut v[k..k + w], step_v);
        }
    }
    add(&mut flow.u, &u[w..]);
    add(&mut flow.v, &v[w..]);
}
}

#[inline(always)]
fn add(list: &mut [f32], more: &[f32]) {
    for (to, more) in list.iter_mut().zip(more) {
        *to += more;
    }
}
