//! Taking the shaking out of footage, for JavaScript. It runs where it is called.

use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::steady::{self, Move, Wish};

/// How the camera moved (src/app/steady/motion.js).
#[napi(object)]
pub struct JsMotion {
    /// Four numbers for each frame.
    pub steps: Float64Array,
    /// The frames where another shot starts, counted from the first of these.
    pub cuts: Vec<u32>,
    pub fps: f64,
    /// How many times as wide as high the picture is.
    pub shape: f64,
}

#[napi(object)]
pub struct JsSteadyWish {
    pub strength: f64,
    pub most: f64,
    pub still: bool,
}

/// How each picture is moved: right, down, turned, grown, and how much it is enlarged to hide
/// the edges.
#[napi(catch_unwind)]
pub fn steady_motion(motion: JsMotion, wish: JsSteadyWish) -> Float64Array {
    let cuts: Vec<usize> = motion.cuts.iter().map(|f| *f as usize).collect();
    let JsSteadyWish { strength, most, still } = wish;
    let moves = steady::steady(&motion.steps, &cuts, motion.fps, motion.shape, &Wish { strength, most, still });
    let numbers = |Move { fix: [x, y, turn, grow], zoom }| [x, y, turn, grow, zoom];
    moves.into_iter().flat_map(numbers).collect::<Vec<f64>>().into()
}
