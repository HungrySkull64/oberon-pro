//! Finds where a point of one picture is in the next, to a small part of a pixel (the way
//! of Lucas and Kanade): first roughly in the smallest pictures, then ever more exactly.

use super::picture::{Level, Picture};

/// Pixels to each side of the point that are compared.
const AROUND: i32 = 7;
const SIDE: usize = 2 * AROUND as usize + 1;
const TRIES: usize = 12;
const EXACT: f32 = 0.01; // pixels
/// How far what was found may differ from what was looked for, on average, of 255.
const DIFFERS_MOST: f32 = 14.0;

/// Where the point went, in pixels of the largest size; None if it can't be found.
pub fn follow(last: &Picture, now: &Picture, (x, y): (f32, f32)) -> Option<(f32, f32)> {
    let mut moved = (0.0, 0.0);
    for (i, (a, b)) in last.levels.iter().zip(&now.levels).enumerate().rev() {
        // The middle of a pixel is half a pixel from its edge at every size.
        let k = 1.0 / (1 << i) as f32;
        let place = ((x + 0.5) * k - 0.5, (y + 0.5) * k - 0.5);
        moved = match follow_in(a, b, place, moved) {
            Some(found) => found,
            // In the smaller pictures it may lie too near the edge. The next one can do without.
            None if i > 0 => moved,
            None => return None,
        };
        if i > 0 {
            moved = (moved.0 * 2.0, moved.1 * 2.0);
        }
    }
    Some((x + moved.0, y + moved.1))
}

fn has_room(level: &Level, x: f32, y: f32, room: f32) -> bool {
    x >= room && y >= room && x + room + 1.0 < level.w as f32 && y + room + 1.0 < level.h as f32
}

/// What is around the point, and how it changes to the right and down.
struct Patch {
    v: [f32; SIDE * SIDE],
    dx: [f32; SIDE * SIDE],
    dy: [f32; SIDE * SIDE],
}

impl Patch {
    fn new(level: &Level, x: f32, y: f32) -> Patch {
        let mut p = Patch { v: [0.0; SIDE * SIDE], dx: [0.0; SIDE * SIDE], dy: [0.0; SIDE * SIDE] };
        each_around(x, y, |k, x, y| {
            p.v[k] = level.at(x, y);
            p.dx[k] = (level.at(x + 1.0, y) - level.at(x - 1.0, y)) / 2.0;
            p.dy[k] = (level.at(x, y + 1.0) - level.at(x, y - 1.0)) / 2.0;
        });
        p
    }
}

#[inline]
fn each_around(x: f32, y: f32, mut what: impl FnMut(usize, f32, f32)) {
    let mut k = 0;
    for j in -AROUND..=AROUND {
        for i in -AROUND..=AROUND {
            what(k, x + i as f32, y + j as f32);
            k += 1;
        }
    }
}

/// How far the point at `place` of `a` moved in `b`, near the guess `moved`.
fn follow_in(a: &Level, b: &Level, (x, y): (f32, f32), moved: (f32, f32)) -> Option<(f32, f32)> {
    let room = AROUND as f32;
    if !has_room(a, x, y, room + 1.0) {
        return None;
    }
    let patch = Patch::new(a, x, y);
    let sum = |p: &[f32], q: &[f32]| p.iter().zip(q).map(|(p, q)| p * q).sum::<f32>();
    let (xx, yy, xy) = (sum(&patch.dx, &patch.dx), sum(&patch.dy, &patch.dy), sum(&patch.dx, &patch.dy));
    let det = xx * yy - xy * xy;
    if det <= 1e-3 * (xx + yy) * (xx + yy) {
        return None; // it looks the same further along
    }
    let (mut u, mut v) = moved;
    for _ in 0..TRIES {
        if !has_room(b, x + u, y + v, room) {
            return None;
        }
        let (mut ex, mut ey) = (0.0, 0.0);
        each_around(x + u, y + v, |k, x, y| {
            let off = patch.v[k] - b.at(x, y);
            ex += off * patch.dx[k];
            ey += off * patch.dy[k];
        });
        let (du, dv) = ((yy * ex - xy * ey) / det, (xx * ey - xy * ex) / det);
        u += du;
        v += dv;
        if du.abs().max(dv.abs()) < EXACT {
            break;
        }
    }
    if !has_room(b, x + u, y + v, room) {
        return None;
    }
    // Light may have changed all over; only what is different besides that counts.
    let mut off = [0.0; SIDE * SIDE];
    each_around(x + u, y + v, |k, x, y| off[k] = patch.v[k] - b.at(x, y));
    let mean = off.iter().sum::<f32>() / off.len() as f32;
    let differs = off.iter().map(|o| (o - mean).abs()).sum::<f32>() / off.len() as f32;
    (differs < DIFFERS_MOST).then_some((u, v))
}
