//! Reading look files, for JavaScript.

use super::err;
use crate::careful::careful;
use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::look::{self, Look};

#[napi(object)]
pub struct JsLook {
    pub id: String,
    pub size: Vec<u32>,
    /// Red, green and blue in 16 bits.
    pub colors: Uint8Array,
}

pub struct ReadLookTask {
    file: Vec<u8>,
}

impl Task for ReadLookTask {
    type Output = Look;
    type JsValue = JsLook;

    fn compute(&mut self) -> Result<Look> {
        careful(|| look::read(&self.file).map_err(err))
    }

    fn resolve(&mut self, _env: Env, look: Look) -> Result<JsLook> {
        Ok(JsLook { id: look.id, size: look.size.map(|n| n as u32).to_vec(), colors: look.colors.into() })
    }
}

/// The look in the bytes of a .cube file. Runs off the main thread.
#[napi(catch_unwind)]
pub fn read_look(file: Uint8Array) -> AsyncTask<ReadLookTask> {
    AsyncTask::new(ReadLookTask { file: file.to_vec() })
}
