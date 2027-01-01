//! The pixels of a frame, and the colors at places between them.

use super::quick::quick;
use super::{Place, Shape};

pub const COLORS: usize = 4;
/// How bright each color is. Together 256.
const RED: u32 = 77;
const GREEN: u32 = 150;
const BLUE: u32 = 29;

/// The pixels of a frame, of either depth.
pub struct Canvas<'a> {
    shape: Shape,
    pub bytes: &'a [u8],
}

impl<'a> Canvas<'a> {
    pub fn new(shape: Shape, bytes: &'a [u8]) -> Canvas<'a> {
        Canvas { shape, bytes }
    }

    /// The colors of a pixel, 0 to 255 or 65535.
    #[inline(always)]
    pub fn pixel(&self, x: usize, y: usize) -> [f32; COLORS] {
        let k = (y * self.shape.width + x) * COLORS;
        if self.shape.deep {
            let p: &[u8; 8] = self.bytes[2 * k..2 * k + 8].try_into().unwrap();
            [0, 2, 4, 6].map(|i| u16::from_le_bytes([p[i], p[i + 1]]) as f32)
        } else {
            let p: &[u8; 4] = self.bytes[k..k + 4].try_into().unwrap();
            p.map(|c| c as f32)
        }
    }

    /// The colors of four pixels in a row, which is quicker than one after another.
    #[inline(always)]
    fn four(&self, x: usize, y: usize) -> [f32; 4 * COLORS] {
        let k = (y * self.shape.width + x) * COLORS;
        if self.shape.deep {
            let p: &[u8; 32] = self.bytes[2 * k..2 * k + 32].try_into().unwrap();
            std::array::from_fn(|i| u16::from_le_bytes([p[2 * i], p[2 * i + 1]]) as f32)
        } else {
            let p: &[u8; 16] = self.bytes[k..k + 16].try_into().unwrap();
            p.map(|c| c as f32)
        }
    }

    /// Where the picture is, inside the see-through bars that make it fit.
    pub fn place(&self) -> Place {
        let (w, h) = (self.shape.width, self.shape.height);
        let shows = |x: usize, y: usize| self.pixel(x, y)[3] > 0.0;
        let row = |y: &usize| (0..w).any(|x| shows(x, *y));
        let column = |x: &usize| (0..h).any(|y| shows(*x, y));
        let (Some(top), Some(left)) = ((0..h).find(row), (0..w).find(column)) else {
            return Place { left: 0, top: 0, width: w, height: h };
        };
        let bottom = (0..h).rev().find(row).unwrap_or(top);
        let right = (0..w).rev().find(column).unwrap_or(left);
        Place { left, top, width: right + 1 - left, height: bottom + 1 - top }
    }

    /// Gray values (0 to 255), one for `k` by `k` pixels.
    pub fn gray(&self, place: Place, k: usize, (w, h): (usize, usize)) -> Vec<f32> {
        let scale = 1.0 / ((RED + GREEN + BLUE) as usize * k * k) as f32;
        let size = COLORS * if self.shape.deep { 2 } else { 1 };
        // The sum of `k` pixels below each other.
        let mut sums = vec![0u32; w * k];
        let mut out = vec![0.0; w * h];
        for (y, row) in out.chunks_exact_mut(w).enumerate() {
            sums.fill(0);
            for j in 0..k {
                let first = ((place.top + y * k + j) * self.shape.width + place.left) * size;
                let pixels = &self.bytes[first..first + w * k * size];
                if self.shape.deep {
                    add_deep(pixels, &mut sums);
                } else {
                    add_gray(pixels, &mut sums);
                }
            }
            for (v, sums) in row.iter_mut().zip(sums.chunks_exact(k)) {
                *v = sums.iter().sum::<u32>() as f32 * scale;
            }
        }
        out
    }

    /// The colors at a place between pixels.
    #[inline(always)]
    pub fn at(&self, place: Place, x: f32, y: f32) -> [f32; COLORS] {
        if self.shape.fine {
            self.sharp(place, x, y)
        } else {
            self.between(place, x, y)
        }
    }

    /// The colors mixed from the four pixels around a place, never from outside of the picture.
    #[inline(always)]
    fn between(&self, place: Place, x: f32, y: f32) -> [f32; COLORS] {
        let (x, y) = within(place, x, y);
        let (i, j) = (x as usize, y as usize);
        let (fx, fy) = (x - i as f32, y - j as f32);
        let (right, below) = ((i + 1).min(place.left + place.width - 1), (j + 1).min(place.top + place.height - 1));
        let (p, q, r, s) = (self.pixel(i, j), self.pixel(right, j), self.pixel(i, below), self.pixel(right, below));
        let mut out = [0.0; COLORS];
        for c in 0..COLORS {
            let above = p[c] + (q[c] - p[c]) * fx;
            let under = r[c] + (s[c] - r[c]) * fx;
            out[c] = above + (under - above) * fy;
        }
        out
    }

    /// The same from the sixteen pixels around it, which keeps fine detail sharp.
    #[inline(always)]
    fn sharp(&self, place: Place, x: f32, y: f32) -> [f32; COLORS] {
        let (x, y) = within(place, x, y);
        let (i, j) = (x as usize, y as usize);
        let (across, down) = (curve(x - i as f32), curve(y - j as f32));
        let (right, bottom) = (place.left + place.width - 1, place.top + place.height - 1);
        if i > place.left && j > place.top && i + 2 <= right && j + 2 <= bottom {
            // Down first, then across: most of it is then done for eight colors at once.
            let mut sums = [0.0; 4 * COLORS];
            for (n, down) in down.into_iter().enumerate() {
                let row = self.four(i - 1, j - 1 + n);
                for c in 0..4 * COLORS {
                    sums[c] += row[c] * down;
                }
            }
            let mut out = [0.0; COLORS];
            for (p, across) in sums.as_chunks::<COLORS>().0.iter().zip(across) {
                for c in 0..COLORS {
                    out[c] += p[c] * across;
                }
            }
            return out;
        }
        let columns = [i.saturating_sub(1).max(place.left), i, (i + 1).min(right), (i + 2).min(right)];
        let rows = [j.saturating_sub(1).max(place.top), j, (j + 1).min(bottom), (j + 2).min(bottom)];
        let mut out = [0.0; COLORS];
        for (y, down) in rows.into_iter().zip(down) {
            for (x, across) in columns.into_iter().zip(across) {
                let (p, much) = (self.pixel(x, y), across * down);
                for c in 0..COLORS {
                    out[c] += p[c] * much;
                }
            }
        }
        out
    }
}

#[inline(always)]
fn within(place: Place, x: f32, y: f32) -> (f32, f32) {
    let (left, top) = (place.left as f32, place.top as f32);
    (x.max(left).min(left + (place.width - 1) as f32), y.max(top).min(top + (place.height - 1) as f32))
}

/// How much four pixels in a row count at `f` of the way from the second to the third.
#[inline(always)]
fn curve(f: f32) -> [f32; 4] {
    let (f2, f3) = (f * f, f * f * f);
    [(-f3 + 2.0 * f2 - f) / 2.0, (3.0 * f3 - 5.0 * f2 + 2.0) / 2.0, (-3.0 * f3 + 4.0 * f2 + f) / 2.0, (f3 - f2) / 2.0]
}

quick! {
/// Adds how bright each pixel is to `sums`.
fn add_gray(pixels: &[u8], sums: &mut [u32]) {
    for (sum, p) in sums.iter_mut().zip(pixels.as_chunks::<4>().0) {
        let p = u32::from_le_bytes(*p);
        *sum += (p & 255) * RED + (p >> 8 & 255) * GREEN + (p >> 16 & 255) * BLUE;
    }
}
}

quick! {
/// The same for pixels of 16 bits a color, of which 8 are enough here.
fn add_deep(pixels: &[u8], sums: &mut [u32]) {
    for (sum, p) in sums.iter_mut().zip(pixels.as_chunks::<8>().0) {
        *sum += p[1] as u32 * RED + p[3] as u32 * GREEN + p[5] as u32 * BLUE;
    }
}
}
