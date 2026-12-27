//! Changing the speed of sound without its pitch, for JavaScript.

use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::sound::stretch::{self, Heard};

#[napi(object)]
pub struct JsStretched {
    /// 48 kHz stereo interleaved.
    pub sound: Float32Array,
    /// The media's sample frame where it would carry on.
    pub next: i64,
}

/// Makes a piece of 1920 sample frames for each of `goals` but the last. They say which
/// sample frame of the media should be heard as each piece starts, the last one as they
/// end. `heard` is the media's sound from sample frame `first` on, and `next` is where the
/// piece before would carry on.
#[napi(catch_unwind)]
pub fn stretch(heard: Float32Array, first: i64, next: i64, goals: Vec<i64>) -> JsStretched {
    let made = stretch::stretch(Heard { sound: &heard, first }, next, &goals);
    JsStretched { sound: Float32Array::new(made.sound), next: made.next }
}
