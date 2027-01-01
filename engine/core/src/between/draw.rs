//! Draws the picture at a moment between two frames: each pixel is fetched from where it was
//! in the first and where it will be in the second, and the two are mixed.

use super::canvas::{Canvas, COLORS};
use super::halfway::Halfway;
use super::quick::quick;
use super::{Place, Shape};
use std::thread;

/// Movement of less than this many pixels can't be seen.
pub const STILL: f32 = 1.0 / 64.0;
/// A frame that counts less than this changes no color by as much as one step.
pub const NOTHING: f32 = 1.0 / 512.0;

/// Draws into `out`. `k`: pixels of the frame to one of `half`.
pub fn draw(shape: Shape, (place, k): (Place, usize), (a, b): (&[u8], &[u8]), half: &Halfway, out: &mut [u8]) {
    if (place.width, place.height) != (shape.width, shape.height) {
        out.copy_from_slice(a); // the bars around the picture
    }
    let across = Across::new(place.width, half.w, k);
    let (a, b) = (Canvas::new(shape, a), Canvas::new(shape, b));
    let picture = Picture { shape, place, scale: k as f32, a, b, half, across };
    let wide = shape.width * COLORS * if shape.deep { 2 } else { 1 };
    let threads = thread::available_parallelism().map_or(1, |n| n.get());
    let rows = shape.height.div_ceil(threads).max(1);
    thread::scope(|s| {
        for (n, part) in out.chunks_mut(rows * wide).enumerate() {
            let picture = &picture;
            s.spawn(move || {
                let mut line = Line::new(place.width);
                for (j, row) in part.chunks_exact_mut(wide).enumerate() {
                    let y = n * rows + j;
                    if y >= place.top && y < place.top + place.height {
                        picture.row(y, &mut line, row);
                    }
                }
            });
        }
    });
}

/// For each pixel of a row, the one of `half` on its left, and how far it is to the next.
struct Across {
    left: Vec<u32>,
    on: Vec<f32>,
}

impl Across {
    fn new(width: usize, w: usize, k: usize) -> Across {
        let place = |x: usize| ((x as f32 + 0.5) / k as f32 - 0.5).clamp(0.0, (w - 1) as f32);
        let left: Vec<u32> = (0..width).map(|x| (place(x) as u32).min(w as u32 - 2)).collect();
        let on = left.iter().enumerate().map(|(x, &i)| place(x) - i as f32).collect();
        Across { left, on }
    }
}

/// What `half` says for a row of pixels of the frame.
pub struct Line {
    pub u: Vec<f32>,
    pub v: Vec<f32>,
    pub second: Vec<f32>,
    /// A row of `half`, between two of its own.
    row: Vec<f32>,
}

impl Line {
    fn new(width: usize) -> Line {
        Line { u: vec![0.0; width], v: vec![0.0; width], second: vec![0.0; width], row: Vec::new() }
    }

    /// Reads what is at `down` rows of `half`, in pixels of the frame.
    fn read(&mut self, half: &Halfway, across: &Across, down: f32, scale: f32) {
        let down = down.clamp(0.0, (half.h - 1) as f32);
        let j = (down as usize).min(half.h - 2);
        for (list, out, scale) in
            [(&half.u, &mut self.u, scale), (&half.v, &mut self.v, scale), (&half.second, &mut self.second, 1.0)]
        {
            let (above, below) = list[j * half.w..(j + 2) * half.w].split_at(half.w);
            mix(above, below, down - j as f32, scale, &mut self.row);
            spread(&self.row, across, out);
        }
    }
}

quick! {
/// Mixes two rows into `out`, `on` of the way from one to the other.
fn mix(above: &[f32], below: &[f32], on: f32, scale: f32, out: &mut Vec<f32>) {
    out.clear();
    out.extend(above.iter().zip(below).map(|(a, b)| (a + (b - a) * on) * scale));
}
}

quick! {
/// Spreads a row of `half` over the pixels of the frame.
fn spread(row: &[f32], across: &Across, out: &mut [f32]) {
    for ((out, &i), on) in out.iter_mut().zip(&across.left).zip(&across.on) {
        let (a, b) = (row[i as usize], row[i as usize + 1]);
        *out = a + (b - a) * on;
    }
}
}

/// Everything a row is drawn from.
struct Picture<'a> {
    shape: Shape,
    place: Place,
    /// Pixels of the frame to one of `half`.
    scale: f32,
    a: Canvas<'a>,
    b: Canvas<'a>,
    half: &'a Halfway,
    across: Across,
}

impl Picture<'_> {
    /// Draws row `y` of the frame into `out`.
    fn row(&self, y: usize, line: &mut Line, out: &mut [u8]) {
        let down = ((y - self.place.top) as f32 + 0.5) / self.scale - 0.5;
        line.read(self.half, &self.across, down, self.scale);
        let size = if self.shape.deep { 2 * COLORS } else { COLORS };
        let out = &mut out[self.place.left * size..][..self.place.width * size];
        #[cfg(target_arch = "x86_64")]
        if self.shape.fine && std::arch::is_x86_feature_detected!("avx2") {
            let (a, b, deep, place, at) = (self.a.bytes, self.b.bytes, self.shape.deep, self.place, self.half.at);
            let both = super::wide::Both { a, b, deep, next: self.shape.width * size, place, at };
            // SAFETY: the processor was just asked whether it has it.
            return unsafe { both.row(y, line, out, |n, pixel| self.pixel(n, y, line, pixel)) };
        }
        for (n, pixel) in out.chunks_exact_mut(size).enumerate() {
            self.pixel(n, y, line, pixel);
        }
    }

    /// Draws pixel `n` of the picture in row `y`.
    fn pixel(&self, n: usize, y: usize, line: &Line, out: &mut [u8]) {
        let (place, at) = (self.place, self.half.at);
        let (x, u, v) = (place.left + n, line.u[n], line.v[n]);
        let second = if line.second[n] < NOTHING { 0.0 } else { line.second[n] };
        let (from, to) = if u.abs().max(v.abs()) < STILL {
            (self.a.pixel(x, y), self.b.pixel(x, y))
        } else {
            (
                self.a.at(place, x as f32 - at * u, y as f32 - at * v),
                self.b.at(place, x as f32 + (1.0 - at) * u, y as f32 + (1.0 - at) * v),
            )
        };
        // Rust keeps a number that is too large or small at the most or least there is.
        let mixed: [f32; COLORS] = std::array::from_fn(|c| from[c] + (to[c] - from[c]) * second + 0.5);
        if self.shape.deep {
            for (to, c) in out.as_chunks_mut::<2>().0.iter_mut().zip(mixed) {
                *to = (c as u16).to_le_bytes();
            }
        } else {
            out.copy_from_slice(&mixed.map(|c| c as u8));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::{Moves, Seen};
    use super::*;

    const WIDTH: usize = 64;
    const HEIGHT: usize = 48;

    /// A bowed pattern that lies `on` pixels further right and down, with bars above and below.
    fn pattern(deep: bool, on: usize) -> Vec<u8> {
        let mut out = Vec::new();
        for (y, x) in (0..HEIGHT).flat_map(|y| (0..WIDTH).map(move |x| (y, x))) {
            let (a, b) = ((x + 40 - on) as f32, (y + 40 - on) as f32);
            let light = |c: f32| 128.0 + 60.0 * (a * 0.3 + c).sin() + 60.0 * (b * 0.25 + a * b * 0.002).cos();
            let is_bar = !(4..HEIGHT - 4).contains(&y);
            for color in [light(0.0), light(1.0), light(2.0), 255.0].map(|v| if is_bar { 0.0 } else { v }) {
                if deep {
                    out.extend(((color * 257.0) as u16).to_le_bytes());
                } else {
                    out.push(color as u8);
                }
            }
        }
        out
    }

    /// Whichever way a processor draws, with or without AVX2, the picture is the same.
    #[test]
    fn a_row_at_once_is_the_same_as_one_pixel_after_another() {
        for deep in [false, true] {
            let shape = Shape { width: WIDTH, height: HEIGHT, deep, fine: true };
            let (a, b) = (pattern(deep, 0), pattern(deep, 3));
            let moves = Moves::between(&Seen::new(shape, &a), &Seen::new(shape, &b)).unwrap();
            let half = Halfway::new(&moves.there, &moves.back, &moves.sure, 0.4);
            let (place, k) = (moves.place, moves.k);
            assert_eq!((place.top, place.height), (4, HEIGHT - 8));
            let across = Across::new(place.width, half.w, k);
            let (a, b) = (Canvas::new(shape, &a), Canvas::new(shape, &b));
            let picture = Picture { shape, place, scale: k as f32, a, b, half: &half, across };
            let size = if deep { 8 } else { 4 };
            let mut line = Line::new(WIDTH);
            for y in place.top..place.top + place.height {
                let (mut row, mut single) = (vec![0; WIDTH * size], vec![0; WIDTH * size]);
                picture.row(y, &mut line, &mut row);
                for (n, pixel) in single.chunks_exact_mut(size).enumerate() {
                    picture.pixel(n, y, &line, pixel);
                }
                let colors = |row: &[u8]| -> Vec<i32> {
                    match deep {
                        true => row.as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes(*c) as i32).collect(),
                        false => row.iter().map(|&c| c as i32).collect(),
                    }
                };
                for (one, other) in colors(&row).into_iter().zip(colors(&single)) {
                    assert!((one - other).abs() <= 1, "row {y}: {one} is not {other}");
                }
            }
        }
    }
}
