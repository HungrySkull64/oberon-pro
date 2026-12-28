//! Draws the picture at a moment between two frames: each pixel is fetched from where it was
//! in the first and where it will be in the second, and the two are mixed.

use super::gray::sample;
use super::halfway::Halfway;
use super::{Place, Shape};
use std::thread;

const COLORS: usize = 4;

/// The pixels of a frame, of either depth.
pub struct Canvas<'a> {
    shape: Shape,
    bytes: &'a [u8],
}

impl<'a> Canvas<'a> {
    pub fn new(shape: Shape, bytes: &'a [u8]) -> Canvas<'a> {
        Canvas { shape, bytes }
    }

    /// The colors of a pixel, 0 to 255 or 65535.
    #[inline]
    fn pixel(&self, x: usize, y: usize) -> [f32; COLORS] {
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
    #[inline]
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
        let scale = if self.shape.deep { 257.0 } else { 1.0 } * (k * k) as f32;
        let mut out = vec![0.0; w * h];
        for (y, row) in out.chunks_exact_mut(w).enumerate() {
            for j in 0..k {
                for (x, sum) in row.iter_mut().enumerate() {
                    for i in 0..k {
                        let [r, g, b, _] = self.pixel(place.left + x * k + i, place.top + y * k + j);
                        *sum += 0.299 * r + 0.587 * g + 0.114 * b;
                    }
                }
            }
            for v in row {
                *v /= scale;
            }
        }
        out
    }

    /// The colors at a place between pixels, never from outside of the picture.
    #[inline]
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
    #[inline]
    fn sharp(&self, place: Place, x: f32, y: f32) -> [f32; COLORS] {
        let (x, y) = within(place, x, y);
        let (i, j) = (x as usize, y as usize);
        let (across, down) = (curve(x - i as f32), curve(y - j as f32));
        let (right, bottom) = (place.left + place.width - 1, place.top + place.height - 1);
        if i > place.left && j > place.top && i + 2 <= right && j + 2 <= bottom {
            let mut out = [0.0; COLORS];
            for (n, down) in down.into_iter().enumerate() {
                let row = self.four(i - 1, j - 1 + n);
                for (p, across) in row.as_chunks::<COLORS>().0.iter().zip(across) {
                    let much = across * down;
                    for c in 0..COLORS {
                        out[c] += p[c] * much;
                    }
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

#[inline]
fn within(place: Place, x: f32, y: f32) -> (f32, f32) {
    let (left, top) = (place.left as f32, place.top as f32);
    (x.max(left).min(left + (place.width - 1) as f32), y.max(top).min(top + (place.height - 1) as f32))
}

/// How much four pixels in a row count at `f` of the way from the second to the third.
#[inline]
fn curve(f: f32) -> [f32; 4] {
    let (f2, f3) = (f * f, f * f * f);
    [(-f3 + 2.0 * f2 - f) / 2.0, (3.0 * f3 - 5.0 * f2 + 2.0) / 2.0, (-3.0 * f3 + 4.0 * f2 + f) / 2.0, (f3 - f2) / 2.0]
}

/// Draws into `out`. `k`: pixels of the frame to one of `half`.
pub fn draw(shape: Shape, (place, k): (Place, usize), (a, b): (&[u8], &[u8]), half: &Halfway, out: &mut [u8]) {
    let wide = shape.width * COLORS * if shape.deep { 2 } else { 1 };
    let threads = thread::available_parallelism().map_or(1, |n| n.get());
    let rows = shape.height.div_ceil(threads).max(1);
    let (a, b) = (Canvas::new(shape, a), Canvas::new(shape, b));
    // The bars around the picture, if any.
    out.copy_from_slice(a.bytes);
    thread::scope(|s| {
        for (n, part) in out.chunks_mut(rows * wide).enumerate() {
            let (a, b) = (&a, &b);
            s.spawn(move || {
                for (j, row) in part.chunks_exact_mut(wide).enumerate() {
                    let y = n * rows + j;
                    if y >= place.top && y < place.top + place.height {
                        draw_row(shape, (place, k), (a, b), half, y, row);
                    }
                }
            });
        }
    });
}

fn draw_row(
    shape: Shape,
    (place, k): (Place, usize),
    (a, b): (&Canvas, &Canvas),
    half: &Halfway,
    y: usize,
    row: &mut [u8],
) {
    let scale = k as f32;
    let down = ((y - place.top) as f32 + 0.5) / scale - 0.5;
    let fetch = if shape.fine { Canvas::sharp } else { Canvas::between };
    let size = if shape.deep { 2 * COLORS } else { COLORS };
    for (x, pixel) in row.chunks_exact_mut(size).enumerate().skip(place.left).take(place.width) {
        let across = ((x - place.left) as f32 + 0.5) / scale - 0.5;
        let [u, v, second] = sample([&half.u, &half.v, &half.second], (half.w, half.h), across, down);
        let (u, v) = (u * scale, v * scale);
        let from = fetch(a, place, x as f32 - half.at * u, y as f32 - half.at * v);
        let to = fetch(b, place, x as f32 + (1.0 - half.at) * u, y as f32 + (1.0 - half.at) * v);
        for c in 0..COLORS {
            // Rust keeps a number that is too large or small at the most or least there is.
            let mixed = from[c] + (to[c] - from[c]) * second + 0.5;
            if shape.deep {
                pixel[2 * c..2 * c + 2].copy_from_slice(&(mixed as u16).to_le_bytes());
            } else {
                pixel[c] = mixed as u8;
            }
        }
    }
}
