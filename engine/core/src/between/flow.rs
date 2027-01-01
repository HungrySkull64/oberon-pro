//! Where every pixel of one picture went in another.

use super::gray::{sample, Gray, Level};
use super::{patches, refine};

/// Right (`u`) and down (`v`) in pixels, a row after another.
pub struct Flow {
    pub w: usize,
    pub h: usize,
    pub u: Vec<f32>,
    pub v: Vec<f32>,
}

impl Flow {
    pub fn still(w: usize, h: usize) -> Flow {
        Flow { w, h, u: vec![0.0; w * h], v: vec![0.0; w * h] }
    }

    #[inline(always)]
    pub fn at(&self, x: f32, y: f32) -> [f32; 2] {
        sample([&self.u, &self.v], (self.w, self.h), x, y)
    }

    /// The same movement for a picture about twice the size.
    fn doubled(&self, (w, h): (usize, usize)) -> Flow {
        let mut out = Flow::still(w, h);
        for y in 0..h {
            for x in 0..w {
                let [u, v] = self.at((x as f32 - 0.5) / 2.0, (y as f32 - 0.5) / 2.0);
                (out.u[y * w + x], out.v[y * w + x]) = (2.0 * u, 2.0 * v);
            }
        }
        out
    }

    /// How much the pictures still differ, on average, with everything moved.
    pub fn left(&self, a: &Gray, b: &Gray) -> f32 {
        let (a, b) = (&a.levels[0], &b.levels[0]);
        let mut sum = 0.0;
        for y in 0..self.h {
            for x in 0..self.w {
                let k = y * self.w + x;
                let [there] = sample([&b.v], b.size(), x as f32 + self.u[k], y as f32 + self.v[k]);
                sum += (a.v[k] - there).abs();
            }
        }
        sum / a.v.len() as f32
    }
}

pub fn flow(a: &Gray, b: &Gray) -> Flow {
    let levels: Vec<(&Level, &Level)> = a.levels.iter().zip(&b.levels).collect();
    let smallest = levels[levels.len() - 1].0;
    let mut flow = Flow::still(smallest.w, smallest.h);
    for (a, b) in levels.into_iter().rev() {
        if flow.w != a.w || flow.h != a.h {
            flow = flow.doubled(a.size());
        }
        flow = patches::moved(a, b, &flow);
        refine::refine(a, b, &mut flow);
    }
    flow
}
