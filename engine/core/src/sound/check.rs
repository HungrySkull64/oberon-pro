//! Listens to pieces of a recording and says what is wrong with it.

use super::spectrum::{to_bands, Curve, Piece, HALF, PITCHES, SPECTRUM};
use super::{frames, RATE};
use std::f64::consts::PI;

const QUIET_SHARE: f64 = 0.12; // this part of a recording, its quietest, is taken to be noise only

#[derive(Clone)]
pub struct Heard {
    /// What the noise sounds like (`to_bands`).
    pub noise: Vec<f64>,
    /// How loud the noise is, in dB, and the voice (or whatever is recorded).
    pub quiet: f64,
    pub voice: f64,
    /// 50 or 60 for mains hum at that pitch, else 0.
    pub hum: f64,
    /// 0 to 100.
    pub wind: f64,
    /// How high the wave goes before it is cut off, or 0 if it isn't.
    pub top: f64,
}

/// The powers of every pitch in a moment, and how loud it was above the rumble.
#[derive(Clone)]
struct Moment {
    power: Box<Curve>,
    db: f64,
}

/// `pieces`: stretches of interleaved stereo sound. None for silence.
pub fn check(pieces: &[Vec<f32>]) -> Option<Heard> {
    let mut heard: Vec<Moment> = pieces.iter().flat_map(|s| moments(s)).filter(|m| m.db > -95.0).collect();
    if heard.len() < 12 {
        return None;
    }
    heard.sort_by(|a, b| a.db.total_cmp(&b.db));
    let still = &heard[..((heard.len() as f64 * QUIET_SHARE) as usize).max(6)];
    let loud = &heard[(heard.len() as f64 * 0.7) as usize..];
    let hum = find_hum(pieces);
    Some(Heard {
        noise: to_bands(&average(still)),
        quiet: loudness(still),
        voice: loudness(loud),
        hum,
        wind: windiness(&heard, hum),
        top: cut_off_top(pieces),
    })
}

fn moments(s: &[f32]) -> Vec<Moment> {
    let mut piece = Piece::default();
    (s.as_chunks::<{ 2 * SPECTRUM }>().0.iter())
        .map(|part| {
            piece.hear(part);
            let mut power = Box::new([0.0; PITCHES]);
            piece.powers(&mut power);
            let sum = 1e-14 + power[5..=HALF].iter().sum::<f64>();
            Moment { power, db: 10.0 * sum.log10() }
        })
        .collect()
}

fn average(list: &[Moment]) -> Curve {
    let count = list.len() as f64;
    std::array::from_fn(|k| list.iter().map(|m| m.power[k] / count).sum())
}

fn loudness(list: &[Moment]) -> f64 {
    let sum: f64 = list.iter().map(|m| 10f64.powf(m.db / 10.0)).sum();
    10.0 * (sum / list.len() as f64).log10()
}

/// How much louder it often is below 70 Hz than where voices are. Next to a hum, only the very
/// deepest part can tell.
fn windiness(heard: &[Moment], hum: f64) -> f64 {
    let deep = |power: &Curve| if hum > 0.0 { 3.0 * power[1] } else { power[1] + power[2] + power[3] };
    let mut over: Vec<f64> = heard.iter().map(|m| 10.0 * (deep(&m.power) + 1e-14).log10() - m.db).collect();
    over.sort_by(f64::total_cmp);
    let often = over[(over.len() as f64 * 0.85) as usize];
    ((40.0 + often * 5.0).clamp(0.0, 100.0) / 5.0).round() * 5.0
}

// ---------- Hum ----------

/// How strong one exact pitch is in a sound of half a second or more.
fn pitch_power(mono: &[f64], hz: f64) -> f64 {
    let n = mono.len() as f64;
    let (mut re, mut im) = (0.0, 0.0);
    for (i, x) in mono.iter().enumerate() {
        let w = 0.5 - 0.5 * (2.0 * PI * i as f64 / n).cos();
        let (sin, cos) = (2.0 * PI * hz * i as f64 / RATE).sin_cos();
        re += x * w * cos;
        im += x * w * sin;
    }
    (re * re + im * im) / (n * n)
}

/// Mains hum is 50 or 60 Hz and its multiples, standing clear of the pitches beside them all
/// the time.
fn find_hum(pieces: &[Vec<f32>]) -> f64 {
    let second = RATE as usize;
    let parts: Vec<Vec<f64>> = (pieces.iter().filter(|s| s.len() >= 2 * second).take(5))
        .map(|s| frames(&s[..2 * second]).iter().map(|q| (q[0] as f64 + q[1] as f64) / 2.0).collect())
        .collect();
    if parts.is_empty() {
        return 0.0;
    }
    let usual = |hz: f64| {
        let mut powers: Vec<f64> = parts.iter().map(|p| pitch_power(p, hz)).collect();
        powers.sort_by(f64::total_cmp);
        powers[(parts.len() - 1) / 2]
    };
    let clear = |hz: f64| {
        let beside = (usual(hz - 7.0) + usual(hz + 7.0)) / 2.0;
        (10.0 * ((usual(hz) + 1e-14) / (beside + 1e-14)).log10()).clamp(0.0, 30.0)
    };
    let score = |base: f64| [1.0, 2.0, 3.0, 5.0].iter().map(|n| clear(base * n)).sum::<f64>() / 4.0;
    let (at50, at60) = (score(50.0), score(60.0));
    match () {
        _ if at50.max(at60) < 12.0 => 0.0,
        _ if at50 > at60 => 50.0,
        _ => 60.0,
    }
}

// ---------- Cut-off tops ----------

/// A level set too high leaves many samples crowded right below one height.
fn cut_off_top(pieces: &[Vec<f32>]) -> f64 {
    let heights = || pieces.iter().flatten().map(|v| v.abs() as f64);
    let top = heights().fold(0.0, f64::max);
    if top < 0.1 {
        return 0.0;
    }
    let crowd = heights().filter(|x| x / top > 0.96).count() as f64;
    let below = heights().filter(|x| x / top > 0.88).count() as f64 - crowd;
    if crowd > 40.0 && crowd > below * 1.5 {
        top * 0.985
    } else {
        0.0
    }
}
