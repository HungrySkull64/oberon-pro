//! Taking where it was filmed out of copies of videos and photos, for JavaScript.

use super::err;
use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::filmed_at;
use std::panic::catch_unwind;
use std::path::Path;

pub struct WipePlaceTask {
    path: String,
}

impl Task for WipePlaceTask {
    type Output = bool;
    type JsValue = bool;

    fn compute(&mut self) -> Result<bool> {
        // A file from someone else must never end the app.
        catch_unwind(|| filmed_at::wipe_place(Path::new(&self.path)))
            .map_err(|_| err("this file can't be read"))?
            .map_err(err)
    }

    fn resolve(&mut self, _env: Env, wiped: bool) -> Result<bool> {
        Ok(wiped)
    }
}

/// Wipes the place out of a copy, off the main thread. False if this kind of file may have
/// one that can't be taken out. Never use it on someone's own file.
#[napi]
pub fn wipe_place(path: String) -> AsyncTask<WipePlaceTask> {
    AsyncTask::new(WipePlaceTask { path })
}
