//! A picture in gray at several sizes, each half the one before.

use super::canvas::Canvas;
use super::Place;

/// The smallest size still has this many pixels on its shorter side.
const SHORTEST: usize = 12;
const LEVELS_MOST: usize = 6;

/// Gray values (0 to 255) a row after another, and how they change to the right and down.
pub struct Level {
    pub w: usize,
    pub h: usize,
    pub v: Vec<f32>,
    pub dx: Vec<f32>,
    pub dy: Vec<f32>,
}

/// Mixes the four pixels around a place in a row-by-row list `w` wide and `h` high. Beyond
/// the edges it is as at the edge.
#[inline(always)]
pub fn sample<const N: usize>(lists: [&[f32]; N], (w, h): (usize, usize), x: f32, y: f32) -> [f32; N] {
    let x = x.max(0.0).min((w - 1) as f32);
    let y = y.max(0.0).min((h - 1) as f32);
    let (i, j) = ((x as usize).min(w - 2), (y as usize).min(h - 2));
    let (fx, fy) = (x - i as f32, y - j as f32);
    let k = j * w + i;
    lists.map(|v| {
        let above = v[k] + (v[k + 1] - v[k]) * fx;
        let below = v[k + w] + (v[k + w + 1] - v[k + w]) * fx;
        above + (below - above) * fy
    })
}

impl Level {
    fn new(w: usize, h: usize, v: Vec<f32>) -> Level {
        let (mut dx, mut dy) = (vec![0.0; w * h], vec![0.0; w * h]);
        for y in 0..h {
            let (up, down) = (y.saturating_sub(1) * w, (y + 1).min(h - 1) * w);
            for x in 0..w {
                let k = y * w + x;
                dx[k] = (v[y * w + (x + 1).min(w - 1)] - v[y * w + x.saturating_sub(1)]) / 2.0;
                dy[k] = (v[down + x] - v[up + x]) / 2.0;
            }
        }
        Level { w, h, v, dx, dy }
    }

    pub fn size(&self) -> (usize, usize) {
        (self.w, self.h)
    }

    /// Half the size, each pixel the average of four.
    fn halved(&self) -> Level {
        let (w, h) = (self.w / 2, self.h / 2);
        let mut v = Vec::with_capacity(w * h);
        for y in 0..h {
            let (a, b) = (&self.v[2 * y * self.w..], &self.v[(2 * y + 1) * self.w..]);
            v.extend((0..w).map(|x| (a[2 * x] + a[2 * x + 1] + b[2 * x] + b[2 * x + 1]) / 4.0));
        }
        Level::new(w, h, v)
    }
}

pub struct Gray {
    /// Pixels of the frame to one of the largest size here, each way.
    pub k: usize,
    /// The largest first.
    pub levels: Vec<Level>,
}

impl Gray {
    pub fn new(canvas: &Canvas, place: Place, k: usize) -> Gray {
        let (w, h) = (place.width / k, place.height / k);
        if w < 2 || h < 2 {
            return Gray { k, levels: Vec::new() };
        }
        let mut levels = vec![Level::new(w, h, canvas.gray(place, k, (w, h)))];
        while levels.len() < LEVELS_MOST {
            let last = &levels[levels.len() - 1];
            if last.w.min(last.h) / 2 < SHORTEST {
                break;
            }
            levels.push(last.halved());
        }
        Gray { k, levels }
    }

    pub fn is_large_enough(&self) -> bool {
        self.levels.first().is_some_and(|l| l.w.min(l.h) >= SHORTEST)
    }

    /// How much two pictures differ, on average, seen from a distance.
    pub fn differs(&self, other: &Gray) -> f32 {
        let (Some(a), Some(b)) = (self.levels.last(), other.levels.last()) else { return 0.0 };
        a.v.iter().zip(&b.v).map(|(a, b)| (a - b).abs()).sum::<f32>() / a.v.len() as f32
    }
}
