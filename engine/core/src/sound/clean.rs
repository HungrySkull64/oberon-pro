//! Decides, pitch by pitch and moment by moment, how much of a sound is noise, wind or the
//! room's echo, and turns that part down.

use super::db_gain;
use super::keep::{Keep, Kept};
use super::spectrum::{from_bands, pitch_of, Curve, SpectrumRun, BANDS, HALF, HOP, PITCHES};
use super::RATE;

/// What to take out. Nothing, unless it is told.
#[derive(Default)]
pub struct Want<'a> {
    /// How many dB to take off steady noise, and what that noise sounds like (`to_bands`).
    pub noise: f64,
    pub profile: Option<&'a [f64]>,
    /// dB added to that, everywhere and for one region.
    pub extra: f64,
    pub low: f64,
    pub mid: f64,
    pub high: f64,
    /// 0 to 100: steadier but less exact.
    pub smooth: f64,
    /// 0 to 100, and the Hz it comes up to.
    pub wind: f64,
    pub reach: f64,
    /// 0 to 100, and the seconds the room rings.
    pub echo: f64,
    pub tail: f64,
    /// Hear only what is taken away.
    pub flip: bool,
}

const HOP_SECONDS: f64 = HOP as f64 / RATE;
const ECHO_LATE: usize = 4; // pieces after a sound when its echo starts to count

#[derive(Default)]
pub struct Cleaner {
    run: SpectrumRun,
    seen: Seen,
}

/// What it remembers of the pieces before. A list is empty until it is needed.
#[derive(Default)]
struct Seen {
    near: Vec<f64>,  // how strong each pitch is lately, for guessing the noise
    least: Vec<f64>, // and the quietest it has been
    clean: Vec<f64>, // how much was left last time
    wind: Vec<f64>,
    echo: Vec<f64>,
    past: Vec<f64>, // the last ECHO_LATE pieces, going round
    turn: usize,    // the oldest of them
    // Worked out from the settings.
    noise: Settled,
    louder: Settled,
    shape: Settled,
}

/// A value for each pitch, worked out again only when what it is made from has changed.
#[derive(Default)]
struct Settled {
    of: Vec<f64>,
    curve: Vec<f64>,
}

impl Settled {
    fn when(&mut self, of: &[f64], at: impl FnOnce() -> Curve) -> &[f64] {
        if self.of != of {
            self.of = of.to_vec();
            self.curve = at().to_vec();
        }
        &self.curve
    }
}

impl Cleaner {
    pub fn run(&mut self, s: &mut [f32], want: &Want) {
        let seen = &mut self.seen;
        self.run.run(s, |power, gain, _| {
            if want.noise > 0.0 {
                seen.less_noise(power, gain, want);
            }
            if want.wind > 0.0 {
                seen.less_wind(power, gain, want);
            }
            if want.echo > 0.0 {
                seen.less_echo(power, gain, want);
            }
            if want.flip {
                gain.iter_mut().for_each(|g| *g = 1.0 - *g);
            }
        });
    }
}

impl Seen {
    fn less_noise(&mut self, power: &Curve, gain: &mut Curve, want: &Want) {
        let profile = want.profile.filter(|p| p.len() == BANDS && p.iter().all(|x| x.is_finite()));
        if profile.is_none() {
            self.guess_noise(power);
        }
        let noise = match profile {
            Some(bands) => self.noise.when(bands, || from_bands(bands)),
            None => &self.least,
        };
        // A guess is the quietest it has been, which is a little less than the noise usually is.
        let times = if profile.is_some() { 1.0 } else { 1.8 };
        let louder = self.louder.when(&[want.extra, want.low, want.mid, want.high], || region_gains(want));
        self.clean.resize(PITCHES, 0.0);
        let least = db_gain(-want.noise);
        let hold = 0.9 + 0.085 * (want.smooth / 100.0);
        let mut raw = [0.0; PITCHES];
        for k in 0..PITCHES {
            let noise = noise[k] * times * louder[k] + 1e-14;
            // Mostly what was there a moment ago, a little what is there now: this keeps
            // what's left of the noise from twittering.
            let now = (power[k] / noise - 1.0).max(0.0);
            let ratio = hold * (self.clean[k] / noise) + (1.0 - hold) * now;
            raw[k] = ratio / (1.0 + ratio);
            self.clean[k] = raw[k] * raw[k] * power[k];
        }
        for k in 0..PITCHES {
            let g = (raw[k.saturating_sub(1)] + 2.0 * raw[k] + raw[(k + 1).min(HALF)]) / 4.0;
            gain[k] *= g.max(least);
        }
    }

    /// The quietest each pitch has been lately is noise.
    fn guess_noise(&mut self, power: &Curve) {
        if self.near.is_empty() {
            self.near = power.to_vec();
            self.least = power.to_vec();
        }
        let rise = 10f64.powf(0.3 * HOP_SECONDS);
        for ((near, least), power) in self.near.iter_mut().zip(&mut self.least).zip(power) {
            *near += (power - *near) * 0.12;
            *least = near.min(*least * rise + 1e-13);
        }
    }

    /// Wind is loudest where voices have nothing, below 70 Hz, and falls away evenly going
    /// up. So what is down there tells how much of the rest is wind.
    fn less_wind(&mut self, power: &Curve, gain: &mut Curve, want: &Want) {
        let deep = (power[1] + power[2] + power[3]) / 3.0;
        let shape = self.shape.when(&[want.reach], || wind_shape(want.reach));
        let more = (0.5 + (want.wind / 100.0) * 5.0) * deep;
        let least = db_gain(-12.0 - want.wind * 0.3);
        self.wind.resize(PITCHES, 1.0);
        for (k, was) in self.wind.iter_mut().enumerate() {
            let g = left_without(shape[k] * more, power[k]).max(least);
            *was += (g - *was) * if g < *was { 0.7 } else { 0.35 };
            gain[k] *= *was;
        }
    }

    /// An echo is what was heard a moment ago, fainter by how fast the room falls silent.
    fn less_echo(&mut self, power: &Curve, gain: &mut Curve, want: &Want) {
        self.echo.resize(PITCHES, 1.0);
        self.past.resize(ECHO_LATE * PITCHES, 0.0);
        let fall = 10f64.powf(-6.0 * ECHO_LATE as f64 * HOP_SECONDS / want.tail);
        let more = 0.4 + (want.echo / 100.0) * 2.6;
        let least = db_gain(-4.0 - want.echo * 0.16);
        // Rings on for as long as the room does.
        let ring = 10f64.powf(-6.0 * HOP_SECONDS / want.tail);
        let oldest = self.turn * PITCHES;
        let newest = (self.turn + ECHO_LATE - 1) % ECHO_LATE * PITCHES;
        for k in 0..PITCHES {
            let before = self.past[newest + k];
            let late = std::mem::replace(
                &mut self.past[oldest + k],
                (power[k] * 0.5 + before * 0.5 * ring).max(before * ring),
            );
            let g = left_without(late * fall * more, power[k]).max(least);
            self.echo[k] += (g - self.echo[k]) * 0.6;
            gain[k] *= self.echo[k];
        }
        self.turn = (self.turn + 1) % ECHO_LATE;
    }
}

/// How loud a pitch stays when `part` of its power is taken away.
fn left_without(part: f64, power: f64) -> f64 {
    (1.0 - part / (power + 1e-14)).max(0.0).sqrt()
}

/// How much louder than measured the noise is taken to be, for each pitch.
fn region_gains(want: &Want) -> Curve {
    std::array::from_fn(|k| {
        let region = match pitch_of(k) {
            hz if hz < 400.0 => want.low,
            hz if hz < 3500.0 => want.mid,
            _ => want.high,
        };
        10f64.powf((want.extra + region) / 10.0)
    })
}

/// How strong wind is at each pitch: 30 dB down where it ends.
fn wind_shape(reach: f64) -> Curve {
    let base = pitch_of(2);
    let steep = 3.0 / (reach / base).max(1.5).log10();
    std::array::from_fn(|k| (pitch_of(k).max(base) / base).powf(-steep))
}

impl Kept for Cleaner {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.run);
        let seen = &mut self.seen;
        for list in [&mut seen.near, &mut seen.least, &mut seen.clean, &mut seen.wind, &mut seen.echo, &mut seen.past] {
            k.one(list);
        }
        k.one(&mut seen.turn);
    }
}
