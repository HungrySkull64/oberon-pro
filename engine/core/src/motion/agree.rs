//! The one movement that most followed points agree on. Pairs of points are tried, each
//! says how all of the picture would have moved, and the one most others go along with wins.

const TRIES: usize = 200;
/// How far from where the movement says a point may be to count as agreeing, in pixels.
const NEAR: f64 = 1.0;
const NEAR_EXACT: f64 = 0.6;
/// Points nearer each other than this say too little about turning.
const APART: f64 = 40.0;

/// From a point to where it went.
pub type Went = ((f32, f32), (f32, f32));

/// Around the middle, (px, py) goes to (a px - b py + x, b px + a py + y).
#[derive(Clone, Copy, Debug)]
pub struct Move {
    pub a: f64,
    pub b: f64,
    pub x: f64,
    pub y: f64,
}

/// A pair of places as seen from the picture's middle.
type Pair = [f64; 4];

impl Move {
    fn misses(&self, [px, py, qx, qy]: Pair) -> f64 {
        let (x, y) = (self.a * px - self.b * py + self.x, self.b * px + self.a * py + self.y);
        (x - qx).hypot(y - qy)
    }

    /// The one that fits these best: the least squares.
    fn fitting(pairs: &[Pair]) -> Option<Move> {
        let n = pairs.len() as f64;
        let mean = |i: usize| pairs.iter().map(|p| p[i]).sum::<f64>() / n;
        let m = [mean(0), mean(1), mean(2), mean(3)];
        let (mut along, mut across, mut spread) = (0.0, 0.0, 0.0);
        for p in pairs {
            let [px, py, qx, qy] = [p[0] - m[0], p[1] - m[1], p[2] - m[2], p[3] - m[3]];
            along += px * qx + py * qy;
            across += px * qy - py * qx;
            spread += px * px + py * py;
        }
        if spread < 1e-6 {
            return None;
        }
        let (a, b) = (along / spread, across / spread);
        Some(Move { a, b, x: m[2] - (a * m[0] - b * m[1]), y: m[3] - (b * m[0] + a * m[1]) })
    }
}

/// Numbers that look random and are the same every time, so a clip always comes out alike.
struct Dice(u64);
impl Dice {
    fn roll(&mut self, sides: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % sides as u64) as usize
    }
}

/// The movement, and how many points agree with it.
pub fn agreed(went: &[Went], (mx, my): (f64, f64)) -> Option<(Move, usize)> {
    if went.len() < 3 {
        return None;
    }
    let from_middle = |&((px, py), (qx, qy)): &Went| [px as f64 - mx, py as f64 - my, qx as f64 - mx, qy as f64 - my];
    let pairs: Vec<Pair> = went.iter().map(from_middle).collect();
    let near = |m: &Move, within: f64| pairs.iter().copied().filter(|&p| m.misses(p) < within).collect::<Vec<_>>();
    let mut dice = Dice(0x9e37_79b9_7f4a_7c15);
    let mut best: Option<(Move, usize)> = None;
    for _ in 0..TRIES {
        let (p, q) = (pairs[dice.roll(pairs.len())], pairs[dice.roll(pairs.len())]);
        if (p[0] - q[0]).hypot(p[1] - q[1]) < APART {
            continue;
        }
        let Some(m) = Move::fitting(&[p, q]) else { continue };
        let count = pairs.iter().filter(|&&p| m.misses(p) < NEAR).count();
        if best.is_none_or(|(_, most)| count > most) {
            best = Some((m, count));
        }
    }
    let (mut m, count) = best?;
    for within in [NEAR, NEAR_EXACT, NEAR_EXACT] {
        let agreeing = near(&m, within);
        if agreeing.len() >= 3 {
            m = Move::fitting(&agreeing)?;
        }
    }
    Some((m, count))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_crowd_going_its_own_way_is_outvoted() {
        let (turn, grow) = (0.02f64, 1.01f64);
        let (a, b) = (grow * turn.cos(), grow * turn.sin());
        let went: Vec<Went> = (0..120)
            .map(|i| {
                let (px, py) = ((i % 12) as f64 * 50.0 - 275.0, (i / 12) as f64 * 30.0 - 135.0);
                let own = if i % 5 < 2 { 6.0 } else { 0.0 };
                let to = (a * px - b * py + 4.0 + own, b * px + a * py - 3.0 - own / 2.0);
                ((px as f32, py as f32), (to.0 as f32, to.1 as f32))
            })
            .collect();
        let (m, count) = agreed(&went, (0.0, 0.0)).unwrap();
        assert_eq!(count, 72);
        for (got, want) in [(m.a, a), (m.b, b), (m.x, 4.0), (m.y, -3.0)] {
            assert!((got - want).abs() < 1e-4, "{m:?}");
        }
    }

    #[test]
    fn too_few_points_say_nothing() {
        assert!(agreed(&[((0.0, 0.0), (1.0, 1.0)); 2], (0.0, 0.0)).is_none());
        assert!(agreed(&[((5.0, 5.0), (6.0, 6.0)); 9], (0.0, 0.0)).is_none());
    }
}
