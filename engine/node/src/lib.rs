//! Node/Electron bindings for the Wave Cut Pro engine. Keep this file thin:
//! the real work lives in `wavecut-core`.

use napi::bindgen_prelude::*;
use napi_derive::napi;
use wavecut_core::player::{self, PlayerConfig};
use wavecut_core::probe::{self, MediaInfo};
use wavecut_core::time::{Rate, TICKS_PER_SECOND};

fn err(e: impl std::fmt::Display) -> Error {
    Error::from_reason(e.to_string())
}

#[napi(object)]
pub struct EngineInfo {
    pub name: String,
    pub version: String,
    pub ticks_per_second: i64,
    pub audio_rate: u32,
}

/// What the engine is, for the About box and to check it loaded.
#[napi]
pub fn engine_info() -> EngineInfo {
    EngineInfo {
        name: "wavecut-engine".into(),
        version: wavecut_core::VERSION.into(),
        ticks_per_second: TICKS_PER_SECOND,
        audio_rate: player::AUDIO_RATE,
    }
}

fn rate(num: i64, den: i64) -> Result<Rate> {
    Rate::new(num, den).ok_or_else(|| err("frame rate must be positive"))
}

#[napi]
pub fn frame_to_ticks(frame: i64, fps_num: i64, fps_den: i64) -> Result<i64> {
    Ok(rate(fps_num, fps_den)?.frame_to_ticks(frame))
}

#[napi]
pub fn ticks_to_frame(ticks: i64, fps_num: i64, fps_den: i64) -> Result<i64> {
    Ok(rate(fps_num, fps_den)?.ticks_to_frame(ticks))
}

// ---- Probing ----

#[napi(object)]
pub struct JsVideoInfo {
    pub codec: String,
    pub width: u32,
    pub height: u32,
    pub fps_num: i64,
    pub fps_den: i64,
    pub rotation: u32,
}

#[napi(object)]
pub struct JsAudioInfo {
    pub codec: String,
    pub sample_rate: u32,
    pub channels: String,
}

#[napi(object)]
pub struct JsMediaInfo {
    pub duration: Option<f64>,
    pub video: Option<JsVideoInfo>,
    pub audio: Option<JsAudioInfo>,
}

pub struct ProbeTask {
    ffmpeg: String,
    path: String,
}

impl Task for ProbeTask {
    type Output = MediaInfo;
    type JsValue = JsMediaInfo;

    fn compute(&mut self) -> Result<MediaInfo> {
        probe::probe(&self.ffmpeg, &self.path).map_err(err)
    }

    fn resolve(&mut self, _env: Env, m: MediaInfo) -> Result<JsMediaInfo> {
        Ok(JsMediaInfo {
            duration: m.duration,
            video: m.video.map(|v| JsVideoInfo {
                codec: v.codec,
                width: v.width,
                height: v.height,
                fps_num: v.rate.num,
                fps_den: v.rate.den,
                rotation: v.rotation,
            }),
            audio: m.audio.map(|a| JsAudioInfo { codec: a.codec, sample_rate: a.sample_rate, channels: a.channels }),
        })
    }
}

/// Finds out what a media file holds. Runs off the main thread.
#[napi]
pub fn probe(ffmpeg: String, path: String) -> AsyncTask<ProbeTask> {
    AsyncTask::new(ProbeTask { ffmpeg, path })
}

// ---- Playback ----

#[napi(object)]
pub struct JsFrame {
    pub time: f64,
    pub index: i64,
    /// RGBA pixels, width * height * 4 bytes.
    pub data: Buffer,
}

fn js_frame(f: player::Frame) -> JsFrame {
    JsFrame { time: f.time, index: f.index, data: f.data.into() }
}

#[napi(object)]
pub struct PlayerOptions {
    pub ffmpeg: String,
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub fps_num: i64,
    pub fps_den: i64,
    pub has_video: bool,
    pub has_audio: bool,
    pub still: Option<bool>,
}

pub struct ExactFrameTask {
    cfg: PlayerConfig,
    index: i64,
}

impl Task for ExactFrameTask {
    type Output = Option<player::Frame>;
    type JsValue = Option<JsFrame>;

    fn compute(&mut self) -> Result<Self::Output> {
        player::exact_frame(&self.cfg, self.index).map_err(err)
    }

    fn resolve(&mut self, _env: Env, f: Self::Output) -> Result<Self::JsValue> {
        Ok(f.map(js_frame))
    }
}

/// Plays one clip. Frames and sound are decoded ahead on their own threads;
/// the app owns the clock and pulls what it needs.
#[napi]
pub struct Player {
    inner: player::Player,
}

#[napi]
impl Player {
    #[napi(constructor)]
    pub fn new(o: PlayerOptions) -> Result<Self> {
        if o.width == 0 || o.height == 0 || o.width % 2 == 1 || o.height % 2 == 1 {
            return Err(err("preview size must be even and above zero"));
        }
        let cfg = PlayerConfig {
            ffmpeg: o.ffmpeg,
            path: o.path,
            width: o.width,
            height: o.height,
            rate: rate(o.fps_num, o.fps_den)?,
            has_video: o.has_video,
            has_audio: o.has_audio,
            still: o.still.unwrap_or(false),
        };
        Ok(Player { inner: player::Player::new(cfg) })
    }

    /// Starts decoding from `time` seconds.
    #[napi]
    pub fn start(&mut self, time: f64) -> Result<()> {
        self.inner.start(time).map_err(err)
    }

    #[napi]
    pub fn stop(&mut self) {
        self.inner.stop();
    }

    /// The newest frame due at `time`, or null if the one on screen still is.
    #[napi]
    pub fn frame_at(&mut self, time: f64) -> Option<JsFrame> {
        self.inner.frame_at(time).map(js_frame)
    }

    #[napi]
    pub fn video_ready(&mut self) -> bool {
        self.inner.video_ready()
    }

    /// Up to `max` ready samples, 48 kHz stereo interleaved.
    #[napi]
    pub fn read_audio(&mut self, max: u32) -> Float32Array {
        Float32Array::new(self.inner.read_audio(max as usize))
    }

    #[napi]
    pub fn ended(&self) -> bool {
        self.inner.ended()
    }

    /// Decodes exactly frame `index`, off the main thread. Null past the end.
    #[napi]
    pub fn exact_frame(&self, index: i64) -> AsyncTask<ExactFrameTask> {
        AsyncTask::new(ExactFrameTask { cfg: self.inner.config().clone(), index })
    }
}

// ---- Waveforms ----

pub struct PeaksTask {
    ffmpeg: String,
    path: String,
    per_second: u32,
}

impl Task for PeaksTask {
    type Output = Vec<f32>;
    type JsValue = Float32Array;

    fn compute(&mut self) -> Result<Vec<f32>> {
        wavecut_core::waveform::peaks(&self.ffmpeg, &self.path, self.per_second).map_err(err)
    }

    fn resolve(&mut self, _env: Env, peaks: Vec<f32>) -> Result<Float32Array> {
        Ok(Float32Array::new(peaks))
    }
}

/// Loudest point (0..1) in each 1/per_second slice of the sound. Runs off the main thread.
#[napi]
pub fn peaks(ffmpeg: String, path: String, per_second: u32) -> AsyncTask<PeaksTask> {
    AsyncTask::new(PeaksTask { ffmpeg, path, per_second })
}
