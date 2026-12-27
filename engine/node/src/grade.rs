//! Balancing and matching the colors of clips, for JavaScript.

use super::careful::careful;
use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::grade::{self, Wheels, KEYS};
use std::collections::HashMap;

pub struct SetWheelsTask {
    pictures: Vec<Vec<u8>>,
    like: Option<Vec<Vec<u8>>>,
}

fn parts(pictures: &[Vec<u8>]) -> Vec<&[u8]> {
    pictures.iter().map(Vec::as_slice).collect()
}

impl Task for SetWheelsTask {
    type Output = Option<Wheels>;
    type JsValue = Option<HashMap<String, f64>>;

    fn compute(&mut self) -> Result<Self::Output> {
        let work = || match &self.like {
            Some(like) => grade::matched(&parts(&self.pictures), &parts(like)),
            None => grade::balanced(&parts(&self.pictures)),
        };
        careful(|| Ok(work()))
    }

    fn resolve(&mut self, _env: Env, wheels: Self::Output) -> Result<Self::JsValue> {
        Ok(wheels.map(|wheels| KEYS.iter().map(|key| key.to_string()).zip(wheels).collect()))
    }
}

/// The Color Wheels' settings that make these pictures (red, green, blue and alpha) feel like
/// the others, or that balance them if there are none. Null if there is nothing to see. Runs
/// off the main thread.
#[napi(catch_unwind)]
pub fn set_wheels(pictures: Vec<Uint8Array>, like: Option<Vec<Uint8Array>>) -> AsyncTask<SetWheelsTask> {
    let copies = |list: Vec<Uint8Array>| list.iter().map(|px| px.to_vec()).collect();
    AsyncTask::new(SetWheelsTask { pictures: copies(pictures), like: like.map(copies) })
}
