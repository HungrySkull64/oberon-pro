//! Sound effects that are only filters: Tone, Equalizer, Low & High Cut and Filter Sweep.
//! The window draws their curves from its own list of the same filters (`filters` in
//! src/app/fx/effects/); test/effect-handles.test.js checks that the two agree.

use super::filter::{shape, Filter, Kind};
use super::{At, Effect, Params};

/// Kind, pitch, width (as Q) and dB. None: not in use.
type Turn = Option<(Kind, f64, f64, f64)>;

fn run_filters(s: &mut [f32], filters: &[Turn], memories: &mut [Filter]) {
    for (filter, memory) in filters.iter().zip(memories) {
        if let Some((kind, hz, q, db)) = *filter {
            memory.run(s, &shape(kind, hz, q, db));
        }
    }
}

/// One that turns a part up or down, or nothing at 0 dB.
fn turned(kind: Kind, hz: f64, q: f64, db: f64) -> Turn {
    (db != 0.0).then_some((kind, hz, q, db))
}

#[derive(Clone, Default)]
pub struct Tone {
    memories: [Filter; 3],
}

impl Effect for Tone {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let filters = [
            turned(Kind::LowShelf, 140.0, 0.707, p.num("low")),
            turned(Kind::Peak, 1200.0, 0.6, p.num("mid")),
            turned(Kind::HighShelf, 6500.0, 0.707, p.num("high")),
        ];
        run_filters(s, &filters, &mut self.memories);
    }
}

#[derive(Clone, Default)]
pub struct Equalizer {
    memories: [Filter; 5],
}

/// The controls of each point: dB, pitch and width.
const POINTS: [(Kind, [&str; 3]); 5] = [
    (Kind::LowShelf, ["g1", "f1", "w1"]),
    (Kind::Peak, ["g2", "f2", "w2"]),
    (Kind::Peak, ["g3", "f3", "w3"]),
    (Kind::Peak, ["g4", "f4", "w4"]),
    (Kind::HighShelf, ["g5", "f5", "w5"]),
];

impl Effect for Equalizer {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let filters = POINTS.map(|(kind, keys)| {
            let [db, hz, width] = keys.map(|key| p.num(key));
            let q = if kind == Kind::Peak { 5.0 * 0.06f64.powf(width / 100.0) } else { 1.2 - width / 110.0 };
            turned(kind, hz, q, db)
        });
        run_filters(s, &filters, &mut self.memories);
    }
}

#[derive(Clone, Default)]
pub struct Cut {
    memories: [Filter; 4],
}

impl Effect for Cut {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let [low, high] = [p.num("low"), p.num("high")];
        let below = |q| (low > 20.0).then_some((Kind::HighPass, low, q, 0.0));
        let above = |q| (high < 20000.0).then_some((Kind::LowPass, high, q, 0.0));
        run_filters(s, &[below(0.541), below(1.307), above(0.541), above(1.307)], &mut self.memories);
    }
}

#[derive(Clone, Default)]
pub struct Sweep {
    memories: [Filter; 2],
}

impl Effect for Sweep {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let kind = if p.word("kind") == "highpass" { Kind::HighPass } else { Kind::LowPass };
        let hz = p.num("freq");
        let sharp = 0.7 + p.share("peak").powi(2) * 9.0;
        run_filters(s, &[Some((kind, hz, sharp, 0.0)), Some((kind, hz, 0.7, 0.0))], &mut self.memories);
    }
}
