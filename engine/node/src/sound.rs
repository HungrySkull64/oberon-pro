//! Sound effects, for JavaScript. They run where they are called: the sound is waited for.

use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::sound::{self, check, spectrum, Step, Values};
use std::collections::HashMap;

/// One effect to be put on a piece of sound (src/app/fx/engine-steps.js).
#[napi(object)]
pub struct JsStep {
    pub kind: String,
    /// What it gave back for the piece before, if there was one.
    pub kept: Option<Uint8Array>,
    /// Where the sound that it gets starts in the clip's media, in seconds.
    pub t: f64,
    /// Sample frames that each set of values is for; 0 when there is only one.
    pub block: u32,
    pub names: Vec<String>,
    /// For each block in turn, a number for each name.
    pub numbers: Float64Array,
    pub word_names: Vec<String>,
    pub words: Vec<String>,
    pub lists: HashMap<String, Float64Array>,
    /// Where in the recording it is from, for an effect that asks.
    pub places: Option<Float64Array>,
}

#[napi(object)]
pub struct EffectSound {
    pub s: Float32Array,
    /// What each of the effects remembers, to be given with the next piece. Never changed
    /// again, so any piece can be gone back to.
    pub kept: Vec<Uint8Array>,
}

/// Puts effects on stereo sound, one after the other.
#[napi]
pub fn sound_effects(s: Float32Array, steps: Vec<JsStep>) -> Result<EffectSound> {
    let mut s = s.to_vec();
    let mut kept = Vec::with_capacity(steps.len());
    for x in steps {
        let step = Step {
            kind: x.kind,
            kept: x.kept.map(|kept| kept.to_vec()).unwrap_or_default(),
            values: Values {
                names: x.names,
                numbers: x.numbers.to_vec(),
                word_names: x.word_names,
                words: x.words,
                lists: x.lists.into_iter().map(|(name, list)| (name, list.to_vec())).collect(),
            },
            t: x.t,
            block: x.block as usize,
            places: x.places.map(|places| places.to_vec()).unwrap_or_default(),
        };
        let Some(after) = sound::run_step(&mut s, &step) else {
            return Err(Error::from_reason(format!("The engine has no sound effect \"{}\"", step.kind)));
        };
        kept.push(after.into());
    }
    Ok(EffectSound { s: s.into(), kept })
}

/// The strongest each pitch is in any of the pieces of 2048 sample frames in `s`.
#[napi]
pub fn pitch_powers(s: Float32Array) -> Float64Array {
    spectrum::strongest(&s).into()
}

/// What is wrong with a recording: see engine/core/src/sound/check.rs.
#[napi(object)]
pub struct JsHeard {
    pub noise: Vec<f64>,
    pub quiet: f64,
    pub voice: f64,
    pub hum: f64,
    pub wind: f64,
    pub top: f64,
}

pub struct CheckTask(Vec<Vec<f32>>);

impl Task for CheckTask {
    type Output = Option<check::Heard>;
    type JsValue = Option<JsHeard>;

    fn compute(&mut self) -> Result<Self::Output> {
        Ok(check::check(&self.0))
    }

    fn resolve(&mut self, _env: Env, heard: Self::Output) -> Result<Option<JsHeard>> {
        let js = |h: check::Heard| JsHeard {
            noise: h.noise,
            quiet: h.quiet,
            voice: h.voice,
            hum: h.hum,
            wind: h.wind,
            top: h.top,
        };
        Ok(heard.map(js))
    }
}

/// Listens to pieces of stereo sound, off the main thread. Null for silence.
#[napi]
pub fn check_sound(pieces: Vec<Float32Array>) -> AsyncTask<CheckTask> {
    AsyncTask::new(CheckTask(pieces.iter().map(|s| s.to_vec()).collect()))
}
