//! A frame in gray at several sizes, each half the one before, and the points in it that
//! can be followed.

/// Sizes: the smallest is an eighth of the largest, so that fast movement stays within
/// reach there.
const LEVELS: usize = 4;
/// One point is picked in each of so many parts of the longer side, so they are spread all
/// over the picture and nothing in it has too much of a say.
const PARTS: usize = 16;
/// How much a point must stand out in both directions, for gray values of 0 to 255.
const STANDS_OUT: f32 = 12.0;
/// Pixels to each side of a point that are looked at.
const AROUND: usize = 2;

/// Gray values, a row after another.
pub struct Level {
    pub w: usize,
    pub h: usize,
    pub v: Vec<f32>,
}

impl Level {
    /// The value at a place between pixels, which must have a pixel on every side.
    #[inline]
    pub fn at(&self, x: f32, y: f32) -> f32 {
        let (i, j) = (x as usize, y as usize);
        let (fx, fy) = (x - i as f32, y - j as f32);
        let k = j * self.w + i;
        let above = self.v[k] + (self.v[k + 1] - self.v[k]) * fx;
        let below = self.v[k + self.w] + (self.v[k + self.w + 1] - self.v[k + self.w]) * fx;
        above + (below - above) * fy
    }

    /// Half the size, each pixel the average of four.
    fn halved(&self) -> Level {
        let (w, h) = (self.w / 2, self.h / 2);
        let mut v = Vec::with_capacity(w * h);
        for y in 0..h {
            let (a, b) = (&self.v[2 * y * self.w..], &self.v[(2 * y + 1) * self.w..]);
            v.extend((0..w).map(|x| (a[2 * x] + a[2 * x + 1] + b[2 * x] + b[2 * x + 1]) / 4.0));
        }
        Level { w, h, v }
    }
}

pub struct Picture {
    /// The largest first.
    pub levels: Vec<Level>,
}

impl Picture {
    pub fn new(w: usize, h: usize, gray: &[u8]) -> Picture {
        let mut levels = vec![Level { w, h, v: gray.iter().map(|&v| v as f32).collect() }];
        while levels.len() < LEVELS {
            levels.push(levels[levels.len() - 1].halved());
        }
        Picture { levels }
    }

    pub fn size(&self) -> (usize, usize) {
        (self.levels[0].w, self.levels[0].h)
    }

    /// How much the two pictures differ, on average.
    pub fn differs(&self, other: &Picture) -> f32 {
        let (a, b) = (&self.levels[LEVELS - 1].v, &other.levels[LEVELS - 1].v);
        a.iter().zip(b).map(|(a, b)| (a - b).abs()).sum::<f32>() / a.len().max(1) as f32
    }

    /// The points to follow, in pixels of the largest size.
    pub fn points(&self) -> Vec<(f32, f32)> {
        // Half the size has less noise, and is quicker.
        let level = &self.levels[1];
        let part = (level.w.max(level.h) / PARTS).max(8);
        let edge = AROUND + 2;
        let mut out = Vec::new();
        for top in (edge..level.h.saturating_sub(edge)).step_by(part) {
            for left in (edge..level.w.saturating_sub(edge)).step_by(part) {
                let (right, bottom) = ((left + part).min(level.w - edge), (top + part).min(level.h - edge));
                let mut best = (STANDS_OUT, None);
                for y in (top..bottom).step_by(2) {
                    for x in (left..right).step_by(2) {
                        let much = stands_out(level, x, y);
                        if much > best.0 {
                            best = (much, Some((2.0 * x as f32 + 0.5, 2.0 * y as f32 + 0.5)));
                        }
                    }
                }
                out.extend(best.1);
            }
        }
        out
    }
}

/// How much what is around a pixel changes in the direction in which it changes least:
/// high for corners, low for plain areas and along straight edges.
fn stands_out(level: &Level, x: usize, y: usize) -> f32 {
    let (mut xx, mut yy, mut xy) = (0.0, 0.0, 0.0);
    for j in y - AROUND..=y + AROUND {
        for i in x - AROUND..=x + AROUND {
            let k = j * level.w + i;
            let dx = (level.v[k + 1] - level.v[k - 1]) / 2.0;
            let dy = (level.v[k + level.w] - level.v[k - level.w]) / 2.0;
            xx += dx * dx;
            yy += dy * dy;
            xy += dx * dy;
        }
    }
    let many = ((2 * AROUND + 1) * (2 * AROUND + 1)) as f32;
    ((xx + yy) / 2.0 - (((xx - yy) / 2.0).powi(2) + xy * xy).sqrt()) / many
}
