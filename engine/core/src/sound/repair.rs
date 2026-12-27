//! Effects that mend a bad recording. Each does one thing; `rescue` does most of it at once.

use super::clean::{Cleaner, Want};
use super::filter::{shape, Filter, Kind};
use super::keep::{Keep, Kept};
use super::mend::{find_clicks, find_tops, Mender};
use super::{db_gain, At, Effect, Params, RATE};

/// Is only what is taken out to be heard?
pub fn is_flipped(p: &Params) -> bool {
    p.word("hear") == "taken"
}

/// What the Noise Remover's controls ask for; Rescue has the same ones.
pub fn noise_wanted<'a>(p: &Params<'a>, noise: f64) -> Want<'a> {
    Want {
        noise,
        profile: p.list("profile"),
        extra: p.num("extra"),
        smooth: p.num("smooth"),
        low: p.num("low"),
        mid: p.num("mid"),
        high: p.num("high"),
        flip: is_flipped(p),
        ..Want::default()
    }
}

/// Lets nothing through below a pitch: steep, as two filters.
#[derive(Default)]
pub struct LowCut([Filter; 2]);

impl LowCut {
    pub fn run(&mut self, s: &mut [f32], hz: f64) {
        let f = shape(Kind::HighPass, hz, 0.7, 0.0);
        self.0.iter_mut().for_each(|filter| filter.run(s, &f));
    }
}

impl Kept for LowCut {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.0);
    }
}

/// Takes out steady noise.
#[derive(Default)]
pub struct Denoise(Cleaner);

impl Effect for Denoise {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        self.0.run(s, &noise_wanted(p, p.num("amount")));
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.0);
    }
}

/// Takes out wind, bumps and rumble.
#[derive(Default)]
pub struct Wind {
    cleaner: Cleaner,
    cut: LowCut,
}

impl Effect for Wind {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let flip = is_flipped(p);
        self.cleaner.run(s, &Want { wind: p.num("amount"), reach: p.num("reach"), flip, ..Want::default() });
        if !flip {
            self.cut.run(s, p.num("cut"));
        }
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.cleaner);
        k.one(&mut self.cut);
    }
}

/// Dries up an echoey room.
#[derive(Default)]
pub struct Dry(Cleaner);

impl Effect for Dry {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let want = Want { echo: p.num("amount"), tail: p.num("tail"), flip: is_flipped(p), ..Want::default() };
        self.0.run(s, &want);
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.0);
    }
}

/// The most multiples of the hum that are taken out (HUM_TIMES in sound-repair.js).
const HUM_TIMES: usize = 16;

/// Takes out electric hum.
#[derive(Default)]
pub struct Hum([Filter; HUM_TIMES]);

impl Hum {
    /// The hum at `base` Hz and what is `times` above it, `depth` dB down, `width` Hz wide.
    pub fn take_out(&mut self, s: &mut [f32], base: f64, times: f64, depth: f64, width: f64) {
        for (i, filter) in self.0.iter_mut().enumerate() {
            let n = (i + 1) as f64;
            if n <= times {
                filter.run(s, &shape(Kind::Peak, base * n, base * n / width, -depth / n.sqrt()));
            }
        }
    }
}

impl Kept for Hum {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.0);
    }
}

impl Effect for Hum {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        self.take_out(s, p.num("base"), p.num("times"), p.num("depth"), p.num("width"));
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(self);
    }
}

/// Mends clicks, ticks and crackle.
#[derive(Default)]
pub struct Clicks(Mender);

impl Effect for Clicks {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let amount = p.num("amount");
        let times = 60.0 * 0.06f64.powf(amount / 100.0);
        let longest = (p.num("longest") / 1000.0) * RATE + 5.0;
        let find = |x: &[f64]| if amount > 0.0 { find_clicks(x, times, longest) } else { Vec::new() };
        self.0.run(s, find, |_, now, _| now, is_flipped(p));
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.0);
    }
}

/// Rebuilds peaks that were recorded too loud and cut off.
#[derive(Default)]
pub struct Unclip(Mender);

impl Effect for Unclip {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let top = db_gain(p.num("top")) * 0.999;
        // A rebuilt peak lies above where it was cut, never below, nor absurdly high.
        // The longer the gap, the less the guess is worth.
        let check = |was: f64, now: f64, length: usize| {
            let over = (now.abs() - was.abs()).min(top * 1.5).max(0.0) * (40.0 / length as f64).min(1.0);
            was.signum() * (was.abs() + if now * was > 0.0 { over } else { 0.0 })
        };
        self.0.run(s, |x| find_tops(x, top), check, false);
        let g = db_gain(p.num("level"));
        s.iter_mut().for_each(|v| *v = (*v as f64 * g) as f32);
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.0);
    }
}
