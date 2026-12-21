//! Node/Electron bindings for the Wave Cut Pro engine. Keep this file thin:
//! the real work lives in `wavecut-core`.

use napi_derive::napi;
use wavecut_core::time::{Rate, TICKS_PER_SECOND};

#[napi(object)]
pub struct EngineInfo {
    pub name: String,
    pub version: String,
    pub ticks_per_second: i64,
}

/// What the engine is, for the About box and to check it loaded.
#[napi]
pub fn engine_info() -> EngineInfo {
    EngineInfo {
        name: "wavecut-engine".into(),
        version: wavecut_core::VERSION.into(),
        ticks_per_second: TICKS_PER_SECOND,
    }
}

fn rate(num: i64, den: i64) -> napi::Result<Rate> {
    Rate::new(num, den).ok_or_else(|| napi::Error::from_reason("frame rate must be positive"))
}

#[napi]
pub fn frame_to_ticks(frame: i64, fps_num: i64, fps_den: i64) -> napi::Result<i64> {
    Ok(rate(fps_num, fps_den)?.frame_to_ticks(frame))
}

#[napi]
pub fn ticks_to_frame(ticks: i64, fps_num: i64, fps_den: i64) -> napi::Result<i64> {
    Ok(rate(fps_num, fps_den)?.ticks_to_frame(ticks))
}
