//! Drawing a row of a picture for export, which takes most of the time, for processors with
//! AVX2. draw.rs does the same for any other, one color at a time, and gives the same colors.

use super::draw::{Line, NOTHING, STILL};
use super::Place;
use std::arch::x86_64::*;

/// Two frames, and where in between them to draw.
pub struct Both<'a> {
    pub a: &'a [u8],
    pub b: &'a [u8],
    /// 16 bits for a color instead of 8.
    pub deep: bool,
    /// Bytes from a pixel to the one below.
    pub next: usize,
    pub place: Place,
    pub at: f32,
}

impl Both<'_> {
    /// Draws row `y` into `out`, which starts at the left of the picture. `edge` draws the
    /// pixels that come from too near an edge.
    #[target_feature(enable = "avx2")]
    pub fn row(&self, y: usize, line: &Line, out: &mut [u8], edge: impl Fn(usize, &mut [u8])) {
        let Place { left, top, width, height } = self.place;
        let size = if self.deep { 8 } else { 4 };
        // Places as x in a and b, then y in a and b.
        let part = _mm_setr_ps(-self.at, 1.0 - self.at, -self.at, 1.0 - self.at);
        let (least_x, least_y) = ((left + 1) as f32, (top + 1) as f32);
        let least = _mm_setr_ps(least_x, least_x, least_y, least_y);
        let (most_x, most_y) = ((left + width) as f32 - 2.0, (top + height) as f32 - 2.0);
        let most = _mm_setr_ps(most_x, most_x, most_y, most_y);
        let still = _mm_set1_ps(STILL);
        let moves = line.u.iter().zip(&line.v).zip(&line.second);
        for (n, (((&u, &v), &second), pixel)) in moves.zip(out.chunks_exact_mut(size)).enumerate() {
            let x = left + n;
            let second = if second < NOTHING { 0.0 } else { second };
            let uv = _mm_setr_ps(u, u, v, v);
            let (from, to) = if _mm_movemask_ps(_mm_cmplt_ps(_mm_andnot_ps(_mm_set1_ps(-0.0), uv), still)) == 15 {
                let k = y * self.next + x * size;
                (self.pixel(self.a, k), self.pixel(self.b, k))
            } else {
                let here = _mm_setr_ps(x as f32, x as f32, y as f32, y as f32);
                let places = _mm_add_ps(here, _mm_mul_ps(part, uv));
                let is_inside = _mm_and_ps(_mm_cmpge_ps(places, least), _mm_cmplt_ps(places, most));
                if _mm_movemask_ps(is_inside) != 15 {
                    edge(n, pixel);
                    continue;
                }
                let whole = _mm_cvttps_epi32(places);
                let on = _mm_sub_ps(places, _mm_cvtepi32_ps(whole));
                let (xs, ys) = (_mm_cvtsi128_si64(whole) as u64, _mm_extract_epi64::<1>(whole) as u64);
                let first = |x: u64, y: u64| (y as usize - 1) * self.next + (x as usize - 1) * size;
                let (on_a, on_b) = (_mm_shuffle_ps::<0b10_00_10_00>(on, on), _mm_shuffle_ps::<0b11_01_11_01>(on, on));
                // A frame that counts for nothing isn't worth fetching.
                let (mut from, mut to) = (_mm_setzero_ps(), _mm_setzero_ps());
                if second < 1.0 {
                    from = self.sixteen(self.a, first(xs & 0xffff_ffff, ys & 0xffff_ffff), on_a);
                }
                if second > 0.0 {
                    to = self.sixteen(self.b, first(xs >> 32, ys >> 32), on_b);
                }
                (from, to)
            };
            let mixed = _mm_add_ps(from, _mm_mul_ps(_mm_sub_ps(to, from), _mm_set1_ps(second)));
            let most = _mm_set1_ps(if self.deep { 65535.0 } else { 255.0 });
            let mixed = _mm_cvttps_epi32(_mm_min_ps(_mm_add_ps(mixed, _mm_set1_ps(0.5)), most));
            let mixed = _mm_packus_epi32(mixed, mixed);
            if self.deep {
                pixel.copy_from_slice(&_mm_cvtsi128_si64(mixed).to_le_bytes());
            } else {
                pixel.copy_from_slice(&_mm_cvtsi128_si32(_mm_packus_epi16(mixed, mixed)).to_le_bytes());
            }
        }
    }

    /// The colors of the pixel that starts at byte `k`.
    #[inline]
    #[target_feature(enable = "avx2")]
    fn pixel(&self, bytes: &[u8], k: usize) -> __m128 {
        let colors = if self.deep {
            _mm_cvtepu16_epi32(_mm_cvtsi64_si128(i64::from_le_bytes(bytes[k..k + 8].try_into().unwrap())))
        } else {
            _mm_cvtepu8_epi32(_mm_cvtsi32_si128(i32::from_le_bytes(bytes[k..k + 4].try_into().unwrap())))
        };
        _mm_cvtepi32_ps(colors)
    }

    /// Mixes four rows of four pixels, the first of which starts at byte `first`. `on`: how far
    /// the place is from the second pixel of the second row to the next, right and down.
    #[inline]
    #[target_feature(enable = "avx2")]
    fn sixteen(&self, bytes: &[u8], first: usize, on: __m128) -> __m128 {
        // How much the rows and the columns count: curve() in canvas.rs, for both at once.
        let f = _mm256_set_m128(_mm_shuffle_ps::<0x55>(on, on), _mm_shuffle_ps::<0x00>(on, on));
        let both = |a: f32, b: f32, c: f32, d: f32| _mm256_setr_ps(a, b, c, d, a, b, c, d);
        let much = _mm256_add_ps(both(1.0, -2.5, 2.0, -0.5), _mm256_mul_ps(f, both(-0.5, 1.5, -1.5, 0.5)));
        let much = _mm256_add_ps(both(-0.5, 0.0, 0.5, 0.0), _mm256_mul_ps(f, much));
        let much = _mm256_add_ps(both(0.0, 1.0, 0.0, 0.0), _mm256_mul_ps(f, much));
        let down = _mm256_permute2f128_ps::<0x11>(much, much);
        let downs = [
            _mm256_permute_ps::<0x00>(down),
            _mm256_permute_ps::<0x55>(down),
            _mm256_permute_ps::<0xaa>(down),
            _mm256_permute_ps::<0xff>(down),
        ];
        let wide = if self.deep { 32 } else { 16 };
        let rows = &bytes[first..first + 3 * self.next + wide];
        // Down first, then across: most of it is then done for eight colors at once.
        let (mut left, mut right) = (_mm256_setzero_ps(), _mm256_setzero_ps());
        for (n, down) in downs.into_iter().enumerate() {
            // SAFETY: `rows` reaches from the start of the first row to the end of the fourth,
            // and `wide` bytes are read of each.
            let (l, r) = unsafe {
                let row = rows.as_ptr().add(n * self.next);
                if self.deep {
                    let (l, r) = (_mm_loadu_si128(row.cast()), _mm_loadu_si128(row.add(16).cast()));
                    (_mm256_cvtepu16_epi32(l), _mm256_cvtepu16_epi32(r))
                } else {
                    let (l, r) = (_mm_loadl_epi64(row.cast()), _mm_loadl_epi64(row.add(8).cast()));
                    (_mm256_cvtepu8_epi32(l), _mm256_cvtepu8_epi32(r))
                }
            };
            left = _mm256_add_ps(left, _mm256_mul_ps(_mm256_cvtepi32_ps(l), down));
            right = _mm256_add_ps(right, _mm256_mul_ps(_mm256_cvtepi32_ps(r), down));
        }
        let across = _mm256_permute2f128_ps::<0x00>(much, much);
        let (one, two) = (_mm256_setr_epi32(0, 0, 0, 0, 1, 1, 1, 1), _mm256_setr_epi32(2, 2, 2, 2, 3, 3, 3, 3));
        let sum = _mm256_add_ps(
            _mm256_mul_ps(left, _mm256_permutevar_ps(across, one)),
            _mm256_mul_ps(right, _mm256_permutevar_ps(across, two)),
        );
        _mm_add_ps(_mm256_castps256_ps128(sum), _mm256_extractf128_ps::<1>(sum))
    }
}
