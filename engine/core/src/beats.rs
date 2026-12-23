//! Finding a song's tempo and where its beats fall, assuming the tempo is
//! steady, as it is in most recorded music. Blending two songs in time and
//! drawing the beats on a waveform both use it.

use crate::ffmpeg;
use std::f64::consts::PI;
use std::io::Read;

const RATE: usize = 12_000;
/// The sound is judged in steps this long (5 ms).
const STEP: usize = 60;
const STEPS_PER_SECOND: f64 = (RATE / STEP) as f64;
/// Longer files are judged by their first ten minutes.
const MOST_SECONDS: usize = 600;
const SLOWEST: f64 = 60.0;
const FASTEST: f64 = 200.0;
const BEATS_IN_BAR: usize = 4;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Beats {
    /// Beats a minute.
    pub bpm: f64,
    /// Seconds to the first beat that sounds like the start of a bar.
    pub first: f64,
    /// 0 (no beat to speak of) to 1 (a metronome).
    pub sure: f64,
}

/// The beats in a file's first sound track; None if it is too short or silent.
pub fn beats(ffmpeg_path: &str, path: &str) -> Result<Option<Beats>, String> {
    let mut cmd = ffmpeg::command(ffmpeg_path);
    cmd.args(["-loglevel", "error", "-t", &MOST_SECONDS.to_string()]);
    ffmpeg::add_input(&mut cmd, path);
    cmd.args(["-map", "0:a:0", "-vn", "-sn", "-ac", "1", "-ar", &RATE.to_string(), "-f", "s16le", "pipe:1"]);
    let mut proc = ffmpeg::spawn(cmd).map_err(|e| format!("could not run FFmpeg: {e}"))?;
    let mut bytes = Vec::new();
    proc.0.stdout.take().unwrap().read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    let sound: Vec<f32> = bytes.as_chunks::<2>().0.iter().map(|b| i16::from_le_bytes(*b) as f32 / 32768.0).collect();
    Ok(find_beats(&sound))
}

/// The beats in mono sound at 12 kHz.
pub fn find_beats(sound: &[f32]) -> Option<Beats> {
    let (hits, low) = hits(sound);
    if (hits.len() as f64) < 4.0 * STEPS_PER_SECOND || hits.iter().all(|h| *h <= 0.0) {
        return None;
    }
    let (rough, sure) = rough_tempo(&hits)?;
    let bpm = exact_tempo(&hits, rough);
    let period = 60.0 * STEPS_PER_SECOND / bpm;
    let phase = best_phase(&hits, period);
    let first = phase + period * strongest_beat(&low, phase, period) as f64;
    Some(Beats { bpm, first: first / STEPS_PER_SECOND, sure })
}

/// How suddenly the sound gets louder at each step: in all of it, and in the bass.
fn hits(sound: &[f32]) -> (Vec<f32>, Vec<f32>) {
    // Bass, middle and treble are judged apart, so a hi-hat counts beside a kick.
    let (slow, fast) = (one_pole(150.0), one_pole(2500.0));
    let (mut bass, mut mid) = (0f32, 0f32);
    let steps = sound.len() / STEP;
    let mut bands = [vec![0f32; steps], vec![0f32; steps], vec![0f32; steps]];
    for (i, x) in sound[..steps * STEP].iter().enumerate() {
        bass += slow * (x - bass);
        mid += fast * (x - mid);
        for (band, v) in bands.iter_mut().zip([bass, mid - bass, x - mid]) {
            band[i / STEP] += v * v;
        }
    }
    let rises = bands.map(|band| rises(&band));
    let all = (0..steps).map(|i| rises.iter().map(|r| r[i]).sum()).collect::<Vec<f32>>();
    let [low, ..] = rises;
    (above_average(&all), low)
}

fn one_pole(hz: f64) -> f32 {
    (1.0 - (-2.0 * PI * hz / RATE as f64).exp()) as f32
}

/// How much louder each step is than the two before, as ears judge it. A band
/// counts for as much as the others however loud it is.
fn rises(energy: &[f32]) -> Vec<f32> {
    let mean = energy.iter().sum::<f32>() / energy.len().max(1) as f32;
    if mean < 1e-7 {
        return vec![0.0; energy.len()];
    }
    let loud: Vec<f32> = energy.iter().map(|e| (1.0 + 10.0 * e / mean).ln()).collect();
    (0..loud.len()).map(|i| if i < 2 { 0.0 } else { (loud[i] - loud[i - 1].max(loud[i - 2])).max(0.0) }).collect()
}

/// Leaves only what stands out from the half second around it.
fn above_average(v: &[f32]) -> Vec<f32> {
    let reach = (STEPS_PER_SECOND / 4.0) as usize;
    let mut sums = vec![0f64; v.len() + 1];
    for (i, x) in v.iter().enumerate() {
        sums[i + 1] = sums[i] + *x as f64;
    }
    (0..v.len())
        .map(|i| {
            let (a, b) = (i.saturating_sub(reach), (i + reach + 1).min(v.len()));
            (v[i] as f64 - (sums[b] - sums[a]) / (b - a) as f64).max(0.0) as f32
        })
        .collect()
}

/// The tempo to within a step or so, from how well the hits line up with
/// themselves a beat later, and how sure that is.
fn rough_tempo(hits: &[f32]) -> Option<(f64, f64)> {
    let mean = hits.iter().sum::<f32>() / hits.len() as f32;
    // Smoothed a little, so a hit that is a step early or late still lines up.
    let v: Vec<f32> = (0..hits.len())
        .map(|i| {
            let at = |j: usize| hits.get(j).copied().unwrap_or(0.0);
            0.25 * at(i.wrapping_sub(1)) + 0.5 * at(i) + 0.25 * at(i + 1) - mean
        })
        .collect();
    let alike = |lag: usize| -> f64 {
        if lag >= v.len() {
            return 0.0;
        }
        let n = v.len() - lag;
        v[..n].iter().zip(&v[lag..]).map(|(a, b)| a * b).sum::<f32>() as f64 / n as f64
    };
    let whole = alike(0);
    if whole <= 0.0 {
        return None;
    }
    let shortest = (60.0 * STEPS_PER_SECOND / FASTEST) as usize;
    let longest = (60.0 * STEPS_PER_SECOND / SLOWEST) as usize;
    let table: Vec<f64> = (0..=longest * 4 + 4).map(|lag| if lag < shortest { 0.0 } else { alike(lag) }).collect();
    // Several beats on, the lag is known more finely than one step.
    let near = |lag: f64| {
        let i = lag.round() as usize;
        table[i - 1..=i + 1].iter().copied().fold(f64::MIN, f64::max)
    };
    let mut best = (f64::MIN, 0.0, 0.0);
    let mut lag = shortest as f64;
    while lag <= longest as f64 {
        let match_ = near(lag) + 0.7 * near(2.0 * lag) + 0.5 * near(4.0 * lag);
        // Of tempos that fit equally well, people tap the one nearest 120.
        let bpm = 60.0 * STEPS_PER_SECOND / lag;
        let score = match_ * (-0.5 * ((bpm / 120.0).log2() / 0.8).powi(2)).exp();
        if score > best.0 {
            best = (score, bpm, match_ / 2.2 / whole);
        }
        lag += 0.25;
    }
    Some((best.1, best.2.clamp(0.0, 1.0)))
}

/// How strongly the hits pulse at a tempo, over the whole length.
fn pulse(hits: &[f32], bpm: f64) -> f64 {
    let size = |times: f64| {
        let turn = 2.0 * PI * times * bpm / 60.0 / STEPS_PER_SECOND;
        let (sin, cos) = turn.sin_cos();
        let (mut re, mut im, mut c, mut s) = (0f64, 0f64, 1f64, 0f64);
        for h in hits {
            re += *h as f64 * c;
            im += *h as f64 * s;
            (c, s) = (c * cos - s * sin, s * cos + c * sin);
        }
        re.hypot(im)
    };
    size(1.0) + size(2.0)
}

/// Narrows the tempo down until the beats stay in step from start to end.
fn exact_tempo(hits: &[f32], rough: f64) -> f64 {
    let mut best = (pulse(hits, rough), rough);
    // One extra turn over the whole length is where a wrong tempo stops matching.
    let turn = 60.0 * STEPS_PER_SECOND / hits.len() as f64;
    let (mut reach, mut step) = (rough * 0.025, turn / 4.0);
    while step > 0.0005 {
        let (middle, tries) = (best.1, (reach / step).ceil() as i32);
        for bpm in (-tries..=tries).map(|i| middle + i as f64 * step) {
            let p = pulse(hits, bpm);
            if p > best.0 {
                best = (p, bpm);
            }
        }
        (reach, step) = (step, step / 4.0);
    }
    // Most music is made at a whole number.
    let whole = best.1.round();
    if (whole - best.1).abs() < (turn / 4.0).clamp(0.02, 0.3) && pulse(hits, whole) > best.0 * 0.97 {
        whole
    } else {
        best.1
    }
}

/// Where in a beat most hits fall, in steps from the start.
fn best_phase(hits: &[f32], period: f64) -> f64 {
    let slots = period.ceil() as usize;
    let mut sums = vec![0f64; slots];
    for (i, h) in hits.iter().enumerate() {
        sums[((i as f64 % period) / period * slots as f64) as usize % slots] += *h as f64;
    }
    let around = |i: usize| sums[(i + slots - 1) % slots] + 2.0 * sums[i] + sums[(i + 1) % slots];
    let top = (0..slots).max_by(|a, b| around(*a).total_cmp(&around(*b))).unwrap_or(0);
    // Between slots: the middle of the weight around the top one.
    let side = |i: usize| sums[i % slots];
    let (before, after) = (side(top + slots - 1), side(top + 1));
    let lean = (after - before) / (before + sums[top] + after).max(1e-9);
    ((top as f64 + 0.5 + lean) * period / slots as f64).rem_euclid(period)
}

/// Which beat of four has the most bass: most likely the first of the bar.
fn strongest_beat(low: &[f32], phase: f64, period: f64) -> usize {
    let mut sums = [0f64; BEATS_IN_BAR];
    let mut n = 0;
    loop {
        let at = (phase + n as f64 * period).round() as usize;
        if at + 2 >= low.len() {
            break;
        }
        sums[n % BEATS_IN_BAR] += low[at.saturating_sub(2)..=at + 2].iter().copied().fold(0f32, f32::max) as f64;
        n += 1;
    }
    // The earliest, unless another is clearly stronger.
    (1..BEATS_IN_BAR).fold(0, |best, i| if sums[i] > sums[best] * 1.05 { i } else { best })
}
