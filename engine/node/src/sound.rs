//! Sound effects, for JavaScript. They run where they are called: the sound is waited for.

use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::sound::chain::{Chain, Step};
use oberon_core::sound::{check, spectrum, Values};
use std::collections::HashMap;

/// One effect to be put on a piece of sound (src/app/fx/engine-steps.js).
#[napi(object)]
pub struct JsStep {
    /// Which of a clip's effects it is. The same one goes on where it was.
    pub id: i64,
    pub kind: String,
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

impl From<JsStep> for Step {
    fn from(x: JsStep) -> Step {
        Step {
            id: x.id,
            kind: x.kind,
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
        }
    }
}

/// The effects on one sound. They remember what they need from piece to piece, so pieces
/// must arrive in order.
#[napi]
pub struct EffectChain {
    chain: Chain,
}

/// A chain as it was at some moment.
#[napi(custom_finalize)]
pub struct EffectMark {
    chain: Chain,
    /// What JavaScript was told that it takes.
    weight: i64,
}

impl ObjectFinalize for EffectMark {
    fn finalize(self, env: Env) -> Result<()> {
        env.adjust_external_memory(-self.weight).map(|_| ())
    }
}

#[napi]
impl EffectChain {
    #[napi(constructor)]
    #[allow(clippy::new_without_default)]
    pub fn new() -> Self {
        EffectChain { chain: Chain::default() }
    }

    /// Puts effects on the next piece of stereo sound, one after the other.
    #[napi]
    pub fn run(&mut self, s: Float32Array, steps: Vec<JsStep>) -> Result<Float32Array> {
        let mut s = s.to_vec();
        for step in steps.into_iter().map(Step::from) {
            if !self.chain.run(&mut s, &step) {
                return Err(Error::from_reason(format!("The engine has no sound effect \"{}\"", step.kind)));
            }
        }
        Ok(s.into())
    }

    #[napi]
    pub fn mark(&self, env: Env) -> Result<EffectMark> {
        let weight = self.chain.weight() as i64;
        env.adjust_external_memory(weight)?;
        Ok(EffectMark { chain: self.chain.clone(), weight })
    }

    /// Goes back to a mark, as often as wanted.
    #[napi]
    pub fn back(&mut self, mark: &EffectMark) {
        self.chain = mark.chain.clone();
    }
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
