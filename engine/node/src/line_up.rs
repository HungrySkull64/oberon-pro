//! Lining up recordings of the same moment, for JavaScript. Both run off the main thread.

use crate::careful::careful;
use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::line_up::{self, Layer, Step};

#[napi(object)]
pub struct JsLayer {
    /// How loud it is, `per_second` times a second.
    pub peaks: Float32Array,
    /// How loud its own voice is.
    pub loud: f64,
    /// Where it lies, in seconds.
    pub from: f64,
    pub to: f64,
    pub track: String,
}

#[napi(object)]
pub struct JsStep {
    /// Seconds it has to move.
    pub by: f64,
    pub sure: bool,
    /// The place in the list of the one it went by, if any.
    pub beside: Option<u32>,
}

pub struct LineUpTask {
    layers: Vec<Layer>,
    per_second: f64,
}

impl Task for LineUpTask {
    type Output = Vec<Step>;
    type JsValue = Vec<JsStep>;

    fn compute(&mut self) -> Result<Vec<Step>> {
        careful(|| Ok(line_up::line_up(&self.layers, self.per_second)))
    }

    fn resolve(&mut self, _env: Env, steps: Vec<Step>) -> Result<Vec<JsStep>> {
        let step = |s: Step| JsStep { by: s.by, sure: s.sure, beside: s.beside.map(|i| i as u32) };
        Ok(steps.into_iter().map(step).collect())
    }
}

/// How much each layer has to move to be in step with the others, in order.
#[napi(catch_unwind)]
pub fn line_up(layers: Vec<JsLayer>, per_second: f64) -> AsyncTask<LineUpTask> {
    let layer = |l: JsLayer| Layer { peaks: l.peaks.to_vec(), loud: l.loud, from: l.from, to: l.to, track: l.track };
    AsyncTask::new(LineUpTask { layers: layers.into_iter().map(layer).collect(), per_second })
}

pub struct SoundStepTask {
    x: Vec<f32>,
    y: Vec<f32>,
    rate: f64,
    reach: f64,
}

impl Task for SoundStepTask {
    type Output = Option<f64>;
    type JsValue = Option<f64>;

    fn compute(&mut self) -> Result<Option<f64>> {
        careful(|| Ok(line_up::step_in_sound(&self.x, &self.y, self.rate, self.reach)))
    }

    fn resolve(&mut self, _env: Env, step: Option<f64>) -> Result<Option<f64>> {
        Ok(step)
    }
}

/// How many seconds later stereo sound `y` should start to be in step with `x`, at most
/// `reach`, or null if they don't say.
#[napi(catch_unwind)]
pub fn step_in_sound(x: Float32Array, y: Float32Array, rate: f64, reach: f64) -> AsyncTask<SoundStepTask> {
    AsyncTask::new(SoundStepTask { x: x.to_vec(), y: y.to_vec(), rate, reach })
}
