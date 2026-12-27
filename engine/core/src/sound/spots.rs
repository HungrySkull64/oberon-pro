//! Spot Repair: single noises, each a box of time and pitch, taken out of a sound or blended with
//! what is around them.

use super::keep::Keep;
use super::repair::is_flipped;
use super::spectrum::{Curve, SpectrumRun, HALF, SPECTRUM};
use super::{db_gain, At, Effect, Params, RATE};

const SOFT: f64 = 0.012; // seconds a spot takes to come and go

struct Spot {
    /// Seconds of the media.
    from: f64,
    to: f64,
    /// Hz.
    low: f64,
    high: f64,
    /// How many dB quieter; without it, it is mended: brought down to what lies just above and
    /// below it.
    less: Option<f64>,
}

#[derive(Default)]
pub struct Spots(SpectrumRun);

impl Effect for Spots {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        // Five numbers each, the last maybe not a number (src/app/fx/sound-spots.js).
        let spots: Vec<Spot> = (p.list("spots").unwrap_or_default().as_chunks::<5>().0.iter())
            .map(|x| Spot { from: x[0], to: x[1], low: x[2], high: x[3], less: Some(x[4]).filter(|x| !x.is_nan()) })
            .collect();
        let strength = p.num("strength") / 100.0;
        let flip = is_flipped(p);
        self.0.run(s, |power, gain, n| {
            let middle = at.place(n as isize + 1 - HALF as isize);
            for spot in &spots {
                let inside = (middle - spot.from).min(spot.to - middle) / (SOFT * 2.0) + 0.5;
                if inside > 0.0 {
                    less_spot(power, gain, spot, inside.min(1.0) * strength);
                }
            }
            if flip {
                gain.iter_mut().for_each(|g| *g = 1.0 - *g);
            }
        });
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.0);
    }
}

/// `much`: 0 to 1, how far the spot's own gain is followed.
fn less_spot(power: &Curve, gain: &mut Curve, spot: &Spot, much: f64) {
    let bin = |hz: f64| (hz * SPECTRUM as f64 / RATE).round().clamp(0.0, HALF as f64) as usize;
    let a = bin(spot.low);
    let b = bin(spot.high).max(a + 1);
    if let Some(less) = spot.less {
        let flat = db_gain(-less).powf(much);
        gain[a..=b.min(HALF)].iter_mut().for_each(|g| *g = g.min(flat));
        return;
    }
    let wide = (b - a).clamp(3, 40);
    let under = usual_power(&power[a.saturating_sub(wide)..a]);
    let over = usual_power(&power[(b + 1).min(HALF + 1)..(b + wide + 1).min(HALF + 1)]);
    for k in a..=b.min(HALF) {
        let goal = between(under, over, (k - a) as f64 / (b - a) as f64);
        gain[k] = gain[k].min((goal / (power[k] + 1e-14)).sqrt().min(1.0).powf(much));
    }
}

/// The middle power of a stretch of pitches, so that a loud neighbour doesn't count.
fn usual_power(near: &[f64]) -> Option<f64> {
    let mut near = near.to_vec();
    let middle = near.len() / 2;
    (!near.is_empty()).then(|| *near.select_nth_unstable_by(middle, f64::total_cmp).1)
}

/// Between the two, evenly in dB. A spot that reaches the end of hearing has one side only.
fn between(under: Option<f64>, over: Option<f64>, along: f64) -> f64 {
    match (under.or(over), over.or(under)) {
        (Some(x), Some(y)) => (x + 1e-14).powf(1.0 - along) * (y + 1e-14).powf(along),
        _ => 0.0,
    }
}
