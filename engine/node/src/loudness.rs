//! Measuring how loud sound is, for JavaScript.

use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::sound::loudness::{Loudness, Peak};

/// Listens to 48 kHz stereo sound, a piece at a time.
#[napi]
pub struct Ears {
    loudness: Loudness,
    peak: Option<Peak>,
}

#[napi]
impl Ears {
    /// `with_peak`: listen for the highest point of the wave too, which takes longer.
    #[napi(constructor, catch_unwind)]
    pub fn new(with_peak: bool) -> Self {
        Ears { loudness: Loudness::default(), peak: with_peak.then(Peak::default) }
    }

    /// The power of each tenth of a second that is complete, left and right added up.
    #[napi(catch_unwind)]
    pub fn hear(&mut self, s: Float32Array) -> Float64Array {
        if let Some(peak) = &mut self.peak {
            peak.hear(&s);
        }
        Float64Array::new(self.loudness.hear(&s))
    }

    /// Frames heard of the tenth of a second that isn't complete yet.
    #[napi(catch_unwind)]
    pub fn waiting(&self) -> u32 {
        self.loudness.waiting() as u32
    }

    /// The highest point so far, also between samples. 1 is as high as a file can hold.
    #[napi(catch_unwind)]
    pub fn peak(&self) -> f64 {
        self.peak.as_ref().map_or(0.0, Peak::most)
    }
}
