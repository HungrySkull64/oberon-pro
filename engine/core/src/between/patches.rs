//! Roughly where each small part of a picture went. Every part starts from the best of a
//! few guesses (what the smaller picture said, and what the parts beside it found), and
//! improves on it a few times, the way of Lucas and Kanade.

use super::flow::Flow;
use super::gray::Level;
use super::quick::quick;

/// Pixels on a side of a part, and from one part to the next: they overlap.
const SIDE: usize = 8;
const STEP: usize = 4;
const PIXELS: usize = SIDE * SIDE;
const TRIES: usize = 6;
const EXACT: f32 = 0.02; // pixels
/// A part that ends up this many pixels from its best guess got lost.
const FAR: f32 = SIDE as f32;

/// The parts lie in rows and columns.
struct Grid {
    across: usize,
    down: usize,
    w: usize,
    h: usize,
}

impl Grid {
    fn new(w: usize, h: usize) -> Grid {
        let count = |side: usize| (side - SIDE).div_ceil(STEP) + 1;
        Grid { across: count(w), down: count(h), w, h }
    }

    /// The top left pixel of a part. The last ones are moved in to fit.
    fn corner(&self, i: usize, j: usize) -> (usize, usize) {
        ((i * STEP).min(self.w - SIDE), (j * STEP).min(self.h - SIDE))
    }
}

/// What a part looks like, less its average, and how it changes to the right and down.
struct Part {
    v: [f32; PIXELS],
    dx: [f32; PIXELS],
    dy: [f32; PIXELS],
    /// For solving: the inverse of the sums of squares of dx and dy.
    inverse: (f32, f32, f32),
}

impl Part {
    #[inline(always)]
    fn new(a: &Level, (left, top): (usize, usize)) -> Part {
        let cut = |list: &[f32]| {
            let mut out = [0.0; PIXELS];
            for (j, row) in out.as_chunks_mut::<SIDE>().0.iter_mut().enumerate() {
                let k = (top + j) * a.w + left;
                row.copy_from_slice(&list[k..k + SIDE]);
            }
            out
        };
        let (v, dx, dy) = (level_out(cut(&a.v)), level_out(cut(&a.dx)), level_out(cut(&a.dy)));
        // A little more than they are, so that plain areas don't run away.
        let (xx, yy, xy) = (dot(&dx, &dx) + 1.0, dot(&dy, &dy) + 1.0, dot(&dx, &dy));
        let det = xx * yy - xy * xy;
        Part { v, dx, dy, inverse: (yy / det, xx / det, xy / det) }
    }
}

#[inline(always)]
fn dot(a: &[f32; PIXELS], b: &[f32; PIXELS]) -> f32 {
    let mut sums = [0.0; SIDE];
    for (a, b) in a.as_chunks::<SIDE>().0.iter().zip(b.as_chunks::<SIDE>().0) {
        for i in 0..SIDE {
            sums[i] += a[i] * b[i];
        }
    }
    sums.iter().sum()
}

/// Takes the average off, so that light that changes doesn't count.
#[inline(always)]
fn level_out(mut v: [f32; PIXELS]) -> [f32; PIXELS] {
    let mean = v.iter().sum::<f32>() / PIXELS as f32;
    for x in &mut v {
        *x -= mean;
    }
    v
}

/// The part of `b` whose top left is at a place between pixels, less its average.
#[inline(always)]
fn look(b: &Level, x: f32, y: f32) -> [f32; PIXELS] {
    let (right, bottom) = ((b.w - SIDE - 1) as f32, (b.h - SIDE - 1) as f32);
    if !(x >= 0.0 && y >= 0.0 && x < right && y < bottom) {
        return level_out(look_over_edge(b, x, y));
    }
    let (i, j) = (x as usize, y as usize);
    let (fx, fy) = (x - i as f32, y - j as f32);
    let (p, q, r, s) = ((1.0 - fx) * (1.0 - fy), fx * (1.0 - fy), (1.0 - fx) * fy, fx * fy);
    let mut out = [0.0; PIXELS];
    for (n, row) in out.as_chunks_mut::<SIDE>().0.iter_mut().enumerate() {
        let k = (j + n) * b.w + i;
        let above: &[f32; SIDE + 1] = b.v[k..k + SIDE + 1].try_into().unwrap();
        let below: &[f32; SIDE + 1] = b.v[k + b.w..k + b.w + SIDE + 1].try_into().unwrap();
        for (i, v) in row.iter_mut().enumerate() {
            *v = above[i] * p + above[i + 1] * q + below[i] * r + below[i + 1] * s;
        }
    }
    level_out(out)
}

/// The same for a part that lies partly outside.
#[cold]
fn look_over_edge(b: &Level, x: f32, y: f32) -> [f32; PIXELS] {
    let along = |from: f32, n: usize, most: usize| {
        let place = (from + n as f32).clamp(0.0, (most - 1) as f32);
        let before = (place as usize).min(most - 2);
        (before, place - before as f32)
    };
    let columns: [(usize, f32); SIDE] = std::array::from_fn(|n| along(x, n, b.w));
    let mut out = [0.0; PIXELS];
    for (n, row) in out.as_chunks_mut::<SIDE>().0.iter_mut().enumerate() {
        let (j, on) = along(y, n, b.h);
        let (above, below) = b.v[j * b.w..(j + 2) * b.w].split_at(b.w);
        for (v, &(i, across)) in row.iter_mut().zip(&columns) {
            let (p, q) = (above[i] + (above[i + 1] - above[i]) * across, below[i] + (below[i + 1] - below[i]) * across);
            *v = p + (q - p) * on;
        }
    }
    out
}

#[inline(always)]
fn differs(part: &Part, there: &[f32; PIXELS]) -> f32 {
    let mut sums = [0.0; SIDE];
    for (a, b) in part.v.as_chunks::<SIDE>().0.iter().zip(there.as_chunks::<SIDE>().0) {
        for i in 0..SIDE {
            sums[i] += (a[i] - b[i]).abs();
        }
    }
    sums.iter().sum()
}

type Move = (f32, f32);

/// Improves on a guess. Gives the better of the two, and how much it differs.
#[inline(always)]
fn improve(part: &Part, b: &Level, (x, y): (f32, f32), guess: Move, off: f32) -> (Move, f32) {
    let (yy, xx, xy) = part.inverse;
    let (mut u, mut v) = guess;
    for _ in 0..TRIES {
        let there = look(b, x + u, y + v);
        let mut left = [0.0; PIXELS];
        for i in 0..PIXELS {
            left[i] = part.v[i] - there[i];
        }
        let (ex, ey) = (dot(&left, &part.dx), dot(&left, &part.dy));
        let (du, dv) = (yy * ex - xy * ey, xx * ey - xy * ex);
        u += du;
        v += dv;
        if du.abs().max(dv.abs()) < EXACT {
            break;
        }
    }
    let now = differs(part, &look(b, x + u, y + v));
    if now < off && (u - guess.0).hypot(v - guess.1) < FAR {
        ((u, v), now)
    } else {
        (guess, off)
    }
}

quick! {
/// Where everything went, given roughly where: `from`.
pub fn moved(a: &Level, b: &Level, from: &Flow) -> Flow {
    let grid = Grid::new(a.w, a.h);
    let mut parts: Vec<Part> = Vec::with_capacity(grid.across * grid.down);
    for j in 0..grid.down {
        for i in 0..grid.across {
            parts.push(Part::new(a, grid.corner(i, j)));
        }
    }
    let mut found: Vec<(Move, f32)> = Vec::with_capacity(parts.len());
    // Down from the top left, then up from the bottom right: a good find spreads both ways.
    for j in 0..grid.down {
        for i in 0..grid.across {
            let n = j * grid.across + i;
            let (left, top) = grid.corner(i, j);
            let middle = (top + SIDE / 2) * a.w + left + SIDE / 2;
            let mut guesses = [(from.u[middle], from.v[middle]), (0.0, 0.0), (0.0, 0.0), (0.0, 0.0)];
            let mut count = 2;
            for beside in [(i > 0).then(|| n - 1), (j > 0).then(|| n - grid.across)].into_iter().flatten() {
                guesses[count] = found[beside].0;
                count += 1;
            }
            found.push(best(&parts[n], b, (left as f32, top as f32), &guesses[..count], None));
        }
    }
    for j in (0..grid.down).rev() {
        for i in (0..grid.across).rev() {
            let n = j * grid.across + i;
            let (left, top) = grid.corner(i, j);
            let beside = [(i + 1 < grid.across).then(|| n + 1), (j + 1 < grid.down).then(|| n + grid.across)];
            let guesses: [Option<Move>; 2] = beside.map(|m| m.map(|m| found[m].0));
            for guess in guesses.into_iter().flatten() {
                found[n] = best(&parts[n], b, (left as f32, top as f32), &[guess], Some(found[n]));
            }
        }
    }
    spread(b, &grid, &parts, &found)
}
}

/// The best guess, improved, unless what there `is` already is better.
#[inline(always)]
fn best(part: &Part, b: &Level, at: (f32, f32), guesses: &[Move], is: Option<(Move, f32)>) -> (Move, f32) {
    let mut better = is.unwrap_or((guesses[0], f32::INFINITY));
    for &guess in guesses {
        let off = differs(part, &look(b, at.0 + guess.0, at.1 + guess.1));
        if off < better.1 {
            better = (guess, off);
        }
    }
    match is {
        Some(is) if better.0 == is.0 => is,
        _ => improve(part, b, at, better.0, better.1),
    }
}

/// Every pixel goes with the parts it is in, most with those under which it looks the same.
#[inline(always)]
fn spread(b: &Level, grid: &Grid, parts: &[Part], found: &[(Move, f32)]) -> Flow {
    let (w, h) = (grid.w, grid.h);
    let mut flow = Flow::still(w, h);
    let mut total = vec![0.0f32; w * h];
    for j in 0..grid.down {
        for i in 0..grid.across {
            let (left, top) = grid.corner(i, j);
            let n = j * grid.across + i;
            let ((u, v), _) = found[n];
            let there = look(b, left as f32 + u, top as f32 + v);
            let rows = parts[n].v.as_chunks::<SIDE>().0.iter().zip(there.as_chunks::<SIDE>().0);
            for (y, (here, there)) in rows.enumerate() {
                let k = (top + y) * w + left;
                let much: [f32; SIDE] = std::array::from_fn(|x| 1.0 / (here[x] - there[x]).abs().max(1.0));
                for (list, by) in [(&mut flow.u, u), (&mut flow.v, v), (&mut total, 1.0)] {
                    for (sum, much) in list[k..k + SIDE].iter_mut().zip(much) {
                        *sum += by * much;
                    }
                }
            }
        }
    }
    for ((u, v), total) in flow.u.iter_mut().zip(&mut flow.v).zip(&total) {
        *u /= total;
        *v /= total;
    }
    flow
}
