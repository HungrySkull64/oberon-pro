//! Voice Synth: a synthesizer's tone, let through at every pitch as loudly as the voice is
//! there.

use super::filter::{shape, Kind, Shape};
use super::pitch::noise_at;
use super::samples::{blend, first_frame, middle};
use super::{frames, frames_mut, glide_over, At, Effect, Params, RATE};

const BANDS: usize = 14;

#[derive(Clone, Default)]
pub struct VoiceSynth {
    phases: [f64; 3],
    bands: [Band; BANDS],
}

/// One stretch of pitches.
#[derive(Clone, Default)]
struct Band {
    /// How loud the voice is in it.
    loud: f64,
    voice: [f64; 2],
    tone: [f64; 2],
}

/// How far a band's loudness moves each sample.
#[derive(Clone)]
struct Glide {
    up: f64,
    down: f64,
}

impl Band {
    fn run(&mut self, filter: &Shape, lift: f64, glide: &Glide, sound: &[[f32; 2]], wet: &mut [f32]) {
        for ([voice, tone], wet) in sound.iter().zip(wet) {
            let now = pass(filter, *voice as f64, &mut self.voice).abs();
            self.loud += (now - self.loud) * if now > self.loud { glide.up } else { glide.down };
            *wet = (*wet as f64 + pass(filter, *tone as f64, &mut self.tone) * self.loud * lift) as f32;
        }
    }
}

/// A band pass on one side only.
fn pass(f: &Shape, x: f64, m: &mut [f64; 2]) -> f64 {
    let y = f.b0 * x + m[0];
    *m = [-f.a1 * y + m[1], f.b2 * x - f.a2 * y];
    y
}

impl VoiceSynth {
    /// The next sample of what says it, `noise` being this moment's.
    fn tone(&mut self, chord: &[f64], note: f64, noise: f64) -> f32 {
        let mut tone = 0f32;
        for (phase, ratio) in self.phases.iter_mut().zip(chord) {
            *phase = (*phase + note * ratio / RATE) % 1.0;
            tone = (tone as f64 + (*phase * 2.0 - 1.0) * 0.2) as f32;
        }
        (tone as f64 + noise) as f32
    }
}

impl Effect for VoiceSynth {
    fn run(&mut self, s: &mut [f32], p: &Params, at: &At) {
        let chord: &[f64] = match p.word("voice") {
            "chord" => &[1.0, 1.26, 1.498],
            "whisper" => &[],
            _ => &[1.0, 1.005],
        };
        let crisp = p.share("crisp");
        // A whisper is noise only. A synth has a little of it, for s and t.
        let noise = |n| if chord.is_empty() { noise_at(n, 5) * 0.8 } else { noise_at(n, 5) * 0.05 * crisp };
        let note = p.num("note");
        let sound: Vec<[f32; 2]> = (first_frame(at.t)..)
            .zip(frames(s))
            .map(|(n, frame)| [middle(frame) as f32, self.tone(chord, note, noise(n))])
            .collect();
        let mut wet = vec![0f32; sound.len()];
        let glide = Glide { up: glide_over(4.0), down: glide_over(28.0) };
        for (b, band) in self.bands.iter_mut().enumerate() {
            let hz = 120.0 * 70f64.powf(b as f64 / (BANDS - 1) as f64);
            let lift = 9.0 * 10f64.powf(b as f64 / BANDS as f64 * (0.3 + crisp));
            band.run(&shape(Kind::BandPass, hz, 4.5, 0.0), lift, &glide, &sound, &mut wet);
        }
        let mix = p.share("mix");
        for (frame, wet) in frames_mut(s).iter_mut().zip(wet) {
            frame.iter_mut().for_each(|x| blend(x, wet as f64, mix));
        }
    }
}
