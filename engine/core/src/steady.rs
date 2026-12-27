//! Taking the shaking out of footage: the way the camera should have gone, and how to move
//! each picture to get there. src/app/steady/ uses it, with the movement `motion` found.
//!
//! A picture is turned and enlarged around its middle, then shifted. That uncovers its
//! edges, so all of a shot is enlarged by the same amount until they are out of sight. Where
//! that would take more than allowed, the camera is followed more closely instead.

mod even;

use even::{average, evened_out, gently_below};
use std::cell::OnceCell;
use std::thread;

/// Right, down, turned and grown. The first two are in picture heights.
type Fix = [f64; 4];

/// Seconds that the camera's way is evened out over, at full strength.
const STEADIEST: f64 = 2.5;
/// Ways to follow it: each evens out over half the time of the one before.
const CLOSER: usize = 7;
/// Following it exactly as it was filmed, after all those ways.
const AS_FILMED: usize = CLOSER;
/// No camera takes more pictures a second; a damaged project can say so.
const MOST_FPS: f64 = 1000.0;
/// Frames; fewer are done sooner than threads start.
const WORTH_THREADS: usize = 2000;
/// How finely the movement is written down.
const FINE: f64 = 1e5;

pub struct Wish {
    /// 0 to 100.
    pub strength: f64,
    /// How far it may zoom in to hide the edges, in percent.
    pub most: f64,
    /// As if it stood on a tripod.
    pub still: bool,
}

/// How a picture is moved, and how much its shot is enlarged to hide the edges.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Move {
    pub fix: Fix,
    pub zoom: f64,
}

/// The moves for every frame. `steps`: how far the picture moved since the frame before, four
/// numbers for each, times `FINE`. `cuts`: the frames where another shot starts. `shape`: how
/// many times as wide as high the picture is.
pub fn steady(steps: &[f64], cuts: &[usize], fps: f64, shape: f64, wish: &Wish) -> Vec<Move> {
    let steps = steps.as_chunks::<4>().0;
    let mut edges: Vec<usize> = cuts.iter().copied().filter(|f| *f > 0 && *f < steps.len()).collect();
    edges.extend([0, steps.len()]);
    edges.sort_unstable();
    edges.dedup();
    let fps = fps.min(MOST_FPS);
    edges.windows(2).flat_map(|w| Shot::new(&steps[w[0]..w[1]], fps, shape, wish).moves(wish, fps)).collect()
}

struct Shot {
    /// Where the picture has got to in each frame, a list for each part of a fix.
    path: [Vec<f64>; 4],
    /// Frames that the calmest way evens out over.
    wide: f64,
    still: bool,
    shape: f64,
    /// The path evened out for each way, worked out when it is first asked for.
    ways: [OnceCell<[Vec<f64>; 4]>; CLOSER],
}

impl Shot {
    fn new(steps: &[Fix], fps: f64, shape: f64, wish: &Wish) -> Shot {
        let path = std::array::from_fn(|part| {
            let mut at = 0.0;
            let gone = steps.iter().skip(1).map(|step| {
                at += step[part] / FINE;
                at
            });
            std::iter::once(0.0).chain(gone).take(steps.len()).collect()
        });
        let wide = STEADIEST * (wish.strength / 100.0).powi(2) * fps;
        Shot { path, wide, still: wish.still, shape, ways: Default::default() }
    }

    /// The fix for a frame, for a way to follow the camera from the calmest, 0, on.
    fn fix(&self, way: usize, frame: usize) -> Fix {
        if way >= AS_FILMED {
            return [0.0; 4];
        }
        let smooth = self.ways[way].get_or_init(|| self.evened(way));
        std::array::from_fn(|part| smooth[part][frame] - self.path[part][frame])
    }

    /// The path evened out for one of the ways, its four parts side by side.
    fn evened(&self, way: usize) -> [Vec<f64>; 4] {
        let wide = self.wide / f64::from(1u32 << way);
        let one_place = self.still && way == 0;
        let part = move |list: &Vec<f64>| {
            if one_place {
                vec![average(list); list.len()]
            } else {
                evened_out(list, wide)
            }
        };
        if self.path[0].len() < WORTH_THREADS {
            return self.path.each_ref().map(part);
        }
        thread::scope(|s| {
            let parts = self.path.each_ref().map(|list| s.spawn(move || part(list)));
            parts.map(|p| p.join().unwrap_or_else(|_| vec![0.0; self.path[0].len()]))
        })
    }

    fn moves(&self, wish: &Wish, fps: f64) -> Vec<Move> {
        let count = self.path[0].len();
        let needs: Vec<f64> = (0..count).map(|f| zoom_to_cover(self.fix(0, f), self.shape)).collect();
        let zoom = needs.iter().fold(1.0, |a: f64, b| a.max(*b)).min(1.0 + wish.most / 100.0);
        // How calm each frame can be: AS_FILMED for the calmest, 0 for as it was filmed.
        let calm = |(f, need): (usize, &f64)| {
            if *need <= zoom {
                return AS_FILMED as u32;
            }
            let fits = |level: &usize| zoom_to_cover(self.fix(AS_FILMED - level, f), self.shape) <= zoom;
            (1..=AS_FILMED).take_while(fits).count() as u32
        };
        let calm: Vec<u32> = needs.iter().enumerate().map(calm).collect();
        let levels = gently_below(&calm, (fps / 2.0).ceil() as usize);
        let moved = |(f, level): (usize, &f64)| Move { fix: self.fix_at(f, *level, zoom), zoom };
        levels.iter().enumerate().map(moved).collect()
    }

    /// The fix for a frame that is followed so calmly, between two of the ways.
    fn fix_at(&self, frame: usize, level: f64, zoom: f64) -> Fix {
        let low = (level as usize).min(AS_FILMED - 1);
        let fix = between(self.fix(AS_FILMED - low, frame), self.fix(AS_FILMED - low - 1, frame), level - low as f64);
        // Between two that fit there is nearly always room; if not, less of it.
        let mut share = 1.0;
        while share > 0.0 {
            let less = between([0.0; 4], fix, share);
            if zoom_to_cover(less, self.shape) <= zoom + 1e-9 {
                return less;
            }
            share -= 0.1;
        }
        [0.0; 4]
    }
}

fn between(a: Fix, b: Fix, share: f64) -> Fix {
    std::array::from_fn(|i| a[i] + (b[i] - a[i]) * share)
}

/// How large a picture must be for a fix to leave no edge in sight.
fn zoom_to_cover([x, y, turn, grow]: Fix, shape: f64) -> f64 {
    let (sin, cos) = turn.sin_cos();
    let small = (-grow).exp();
    let off = [(cos * x + sin * y).abs() * small, (cos * y - sin * x).abs() * small];
    let seen = [(cos.abs() * shape + sin.abs()) * small, (sin.abs() * shape + cos.abs()) * small];
    let share = ((shape - 2.0 * off[0]) / seen[0]).min((1.0 - 2.0 * off[1]) / seen[1]);
    if share > 0.0 {
        (1.0 / share).max(1.0)
    } else {
        f64::INFINITY
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WISH: Wish = Wish { strength: 60.0, most: 15.0, still: false };

    /// The steps of a picture that is at `down(frame)`.
    fn steps(count: usize, down: impl Fn(f64) -> f64) -> Vec<f64> {
        (0..count).flat_map(|i| [0.0, (down(i as f64) - down(i as f64 - 1.0)) * FINE, 0.0, 0.0]).collect()
    }

    #[test]
    fn shots_are_steadied_apart_from_each_other() {
        let shaking = steps(300, |i| if i < 100.0 { 0.0 } else { 0.01 * i.sin() });
        let moves = steady(&shaking, &[100], 30.0, 16.0 / 9.0, &WISH);
        assert_eq!(moves.len(), 300);
        assert!(moves[..100].iter().all(|m| m.zoom == 1.0 && m.fix == [0.0; 4]));
        assert!(moves[100..].iter().all(|m| m.zoom > 1.01));
    }

    #[test]
    fn it_follows_the_camera_where_there_is_no_room() {
        let wild = steps(300, |i| 0.3 * (i / 9.0).sin());
        for most in [0.0, 3.0, 50.0] {
            for still in [false, true] {
                for m in steady(&wild, &[], 30.0, 16.0 / 9.0, &Wish { most, still, ..WISH }) {
                    assert!(m.zoom <= 1.0 + most / 100.0 && zoom_to_cover(m.fix, 16.0 / 9.0) <= m.zoom + 1e-9);
                }
            }
        }
    }

    #[test]
    fn a_motion_that_makes_no_sense_does_no_harm() {
        let odd = [1e300, -1e300, f64::MAX, 0.0, 1.0, 1e300, 5.0, -7.0];
        let steps: Vec<f64> = odd.iter().cycle().take(4 * 3000 + 3).copied().collect();
        for fps in [1e-300, 30.0, 1e300, f64::INFINITY] {
            for shape in [1e-300, 1.0, 1e300] {
                for wish in [WISH, Wish { still: true, ..WISH }, Wish { strength: 1e300, most: -1e300, still: false }] {
                    assert_eq!(steady(&steps, &[7, 3, 3, 0, 2000, 1 << 40], fps, shape, &wish).len(), 3000);
                }
            }
        }
        assert!(steady(&[], &[1], 30.0, 1.0, &WISH).is_empty());
    }
}
