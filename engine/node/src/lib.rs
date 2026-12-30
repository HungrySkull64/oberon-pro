//! Node/Electron bindings for the Oberon Pro engine. Keep this file thin:
//! the real work lives in `oberon-core`.

mod careful;
pub mod filmed_at;
pub mod grade;
pub mod line_up;
pub mod look;
pub mod loudness;
pub mod mixer;
pub mod outlines;
pub mod sound;
pub mod steady;
pub mod stretch;
pub mod talk;

use careful::careful;
use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::beats::{self, Beats};
use oberon_core::encoders::Encoder;
use oberon_core::exact::{self, Stop};
use oberon_core::export::{ExportConfig, Exporter as CoreExporter, Format, Quality, Stopper};
use oberon_core::motion::{MotionConfig, MotionFinder as CoreFinder, Step};
use oberon_core::player::{self, PlayerConfig};
use oberon_core::probe::{self, MediaInfo};
use oberon_core::strip::{self, StripConfig};
use oberon_core::time::{Rate, TICKS_PER_SECOND};
use oberon_core::trial;
use oberon_core::waveform::{self, Sides};
use std::sync::{Arc, Mutex};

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
#[napi(catch_unwind)]
pub fn engine_info() -> EngineInfo {
    EngineInfo {
        name: "oberon-engine".into(),
        version: oberon_core::VERSION.into(),
        ticks_per_second: TICKS_PER_SECOND,
        audio_rate: player::AUDIO_RATE,
    }
}

/// The kinds of file FFmpeg may open, for the parts of the app that run it themselves.
#[napi(catch_unwind)]
pub fn media_formats() -> String {
    oberon_core::ffmpeg::FORMATS.into()
}

fn rate(num: i64, den: i64) -> Result<Rate> {
    Rate::new(num, den).ok_or_else(|| err("frame rate must be positive"))
}

#[napi(catch_unwind)]
pub fn frame_to_ticks(frame: i64, fps_num: i64, fps_den: i64) -> Result<i64> {
    Ok(rate(fps_num, fps_den)?.frame_to_ticks(frame))
}

#[napi(catch_unwind)]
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
    pub full_range: bool,
    /// Bits a color.
    pub depth: u32,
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
        careful(|| probe::probe(&self.ffmpeg, &self.path).map_err(err))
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
                full_range: v.full_range,
                depth: v.depth,
            }),
            audio: m.audio.map(|a| JsAudioInfo { codec: a.codec, sample_rate: a.sample_rate, channels: a.channels }),
        })
    }
}

/// Finds out what a media file holds. Runs off the main thread.
#[napi(catch_unwind)]
pub fn probe(ffmpeg: String, path: String) -> AsyncTask<ProbeTask> {
    AsyncTask::new(ProbeTask { ffmpeg, path })
}

// ---- Playback ----

#[napi(object)]
pub struct JsFrame {
    pub time: f64,
    pub index: i64,
    /// RGBA pixels: a byte for each color, or a 16-bit float from a `deep` player.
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
    pub fine: Option<bool>,
    pub deep: Option<bool>,
    pub full_range: Option<bool>,
}

/// Which picture: a frame, or the one for a time, which may lie between two.
#[derive(Clone, Copy)]
pub enum Exact {
    Frame(i64),
    Moment(f64),
}

pub struct ExactFrameTask {
    cfg: PlayerConfig,
    which: Exact,
    stop: Stop,
}

impl Task for ExactFrameTask {
    type Output = Option<player::Frame>;
    type JsValue = Option<JsFrame>;

    fn compute(&mut self) -> Result<Self::Output> {
        careful(|| {
            match self.which {
                Exact::Frame(index) => exact::exact_frame(&self.cfg, index, &self.stop),
                Exact::Moment(time) => exact::exact_moment(&self.cfg, time, &self.stop),
            }
            .map_err(err)
        })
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
    /// Stops the exact frame asked for last.
    exact: Mutex<Stop>,
}

#[napi]
impl Player {
    #[napi(constructor, catch_unwind)]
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
            fine: o.fine.unwrap_or(false),
            deep: o.deep.unwrap_or(false),
            full_range: o.full_range.unwrap_or(false),
            raw: false,
        };
        Ok(Player { inner: player::Player::new(cfg), exact: Mutex::default() })
    }

    /// Starts decoding from `time` seconds.
    #[napi(catch_unwind)]
    pub fn start(&mut self, time: f64) -> Result<()> {
        self.inner.start(time).map_err(err)
    }

    /// Starts decoding pictures from `time` seconds backwards.
    #[napi(catch_unwind)]
    pub fn start_back(&mut self, time: f64) -> Result<()> {
        self.inner.start_back(time).map_err(err)
    }

    /// Starts drawing the pictures for these times, also those between two frames.
    #[napi(catch_unwind)]
    pub fn start_smooth(&mut self, times: Float64Array) -> Result<()> {
        self.inner.start_smooth(times.to_vec()).map_err(err)
    }

    #[napi(catch_unwind)]
    pub fn stop(&mut self) {
        self.inner.stop();
    }

    /// The newest frame due at `time`, or null if the one on screen still is.
    #[napi(catch_unwind)]
    pub fn frame_at(&mut self, time: f64) -> Option<JsFrame> {
        self.inner.frame_at(time).map(js_frame)
    }

    /// Copies the newest frame due at `time` into `target`; false if there is none.
    #[napi(catch_unwind)]
    pub fn copy_frame_at(&mut self, time: f64, mut target: Uint8Array) -> bool {
        // Safe: called on the window's own thread, which is the only user of `target`.
        self.inner.copy_frame_at(time, unsafe { target.as_mut() })
    }

    /// True once `frameAt(time)` is sure to be right (for export).
    #[napi(catch_unwind)]
    pub fn frame_ready(&mut self, time: f64) -> bool {
        self.inner.frame_ready(time)
    }

    /// The time from which the file had no pictures, if that was reached.
    #[napi(catch_unwind)]
    pub fn picture_end(&self) -> Option<f64> {
        self.inner.picture_end()
    }

    #[napi(catch_unwind)]
    pub fn video_ready(&mut self) -> bool {
        self.inner.video_ready()
    }

    /// Up to `max` ready samples, 48 kHz stereo interleaved.
    #[napi(catch_unwind)]
    pub fn read_audio(&mut self, max: u32) -> Float32Array {
        Float32Array::new(self.inner.read_audio(max as usize))
    }

    #[napi(catch_unwind)]
    pub fn ended(&self) -> bool {
        self.inner.ended()
    }

    /// Decodes exactly frame `index`, off the main thread. Null past the end.
    #[napi(catch_unwind)]
    pub fn exact_frame(&self, index: i64) -> AsyncTask<ExactFrameTask> {
        self.exact_task(Exact::Frame(index))
    }

    /// The picture for `time`, drawn from two frames if it lies between them.
    #[napi(catch_unwind)]
    pub fn exact_moment(&self, time: f64) -> AsyncTask<ExactFrameTask> {
        self.exact_task(Exact::Moment(time))
    }

    fn exact_task(&self, which: Exact) -> AsyncTask<ExactFrameTask> {
        // Not `&mut self`: the app may ask for the next one while this one is locked.
        let stop = Stop::default();
        *self.exact.lock().unwrap() = stop.clone();
        AsyncTask::new(ExactFrameTask { cfg: self.inner.config().clone(), which, stop })
    }

    /// Gives up on the exact frame asked for last, which then comes back as null.
    #[napi(catch_unwind)]
    pub fn drop_exact_frame(&self) {
        self.exact.lock().unwrap().stop();
    }
}

// ---- Pictures for scrubbing ----

#[napi(object)]
pub struct StripOptions {
    pub ffmpeg: String,
    pub path: String,
    /// The pictures' longest side.
    pub longest: u32,
    /// Pictures per second of the clip; they are counted at this rate from its start.
    pub fps_num: i64,
    pub fps_den: i64,
}

enum StripPart {
    Run { first: i64, count: u32 },
    Overview { at: Vec<i64>, run: u32 },
}

pub struct StripTask {
    cfg: StripConfig,
    part: StripPart,
}

impl StripTask {
    fn start(o: StripOptions, part: StripPart) -> Result<AsyncTask<StripTask>> {
        let rate = rate(o.fps_num, o.fps_den)?;
        let cfg = StripConfig { ffmpeg: o.ffmpeg, path: o.path, longest: o.longest, rate };
        Ok(AsyncTask::new(StripTask { cfg, part }))
    }
}

impl Task for StripTask {
    type Output = Vec<Vec<u8>>;
    type JsValue = Vec<Buffer>;

    fn compute(&mut self) -> Result<Self::Output> {
        careful(|| {
            match &self.part {
                StripPart::Run { first, count } => strip::strip(&self.cfg, *first, *count),
                StripPart::Overview { at, run } => strip::overview(&self.cfg, at, *run),
            }
            .map_err(err)
        })
    }

    fn resolve(&mut self, _env: Env, pictures: Self::Output) -> Result<Vec<Buffer>> {
        Ok(pictures.into_iter().map(Buffer::from).collect())
    }
}

/// `count` JPEGs of a clip from picture `first` on. Runs off the main thread.
#[napi(catch_unwind)]
pub fn strip(o: StripOptions, first: i64, count: u32) -> Result<AsyncTask<StripTask>> {
    StripTask::start(o, StripPart::Run { first, count })
}

/// `run` rough JPEGs in a row from each picture number in `at` on, empty where there
/// is none. Runs off the main thread.
#[napi(catch_unwind)]
pub fn overview(o: StripOptions, at: Vec<i64>, run: u32) -> Result<AsyncTask<StripTask>> {
    StripTask::start(o, StripPart::Overview { at, run })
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
        careful(|| waveform::peaks(&self.ffmpeg, &self.path, self.per_second).map_err(err))
    }

    fn resolve(&mut self, _env: Env, peaks: Vec<f32>) -> Result<Float32Array> {
        Ok(Float32Array::new(peaks))
    }
}

/// Loudest point (0..1) in each 1/per_second slice of the sound. Runs off the main thread.
#[napi(catch_unwind)]
pub fn peaks(ffmpeg: String, path: String, per_second: u32) -> AsyncTask<PeaksTask> {
    AsyncTask::new(PeaksTask { ffmpeg, path, per_second })
}

pub struct SidesTask {
    ffmpeg: String,
    path: String,
    stereo: bool,
    per_second: u32,
}

/// The shape of a sound on each side (oberon-core's `waveform::Sides`).
#[napi(object)]
pub struct JsSides {
    pub close: Int16Array,
    pub wide: Int16Array,
}

impl Task for SidesTask {
    type Output = Sides;
    type JsValue = JsSides;

    fn compute(&mut self) -> Result<Sides> {
        careful(|| waveform::sides(&self.ffmpeg, &self.path, self.stereo, self.per_second).map_err(err))
    }

    fn resolve(&mut self, _env: Env, s: Sides) -> Result<JsSides> {
        Ok(JsSides { close: s.close.into(), wide: s.wide.into() })
    }
}

/// The shape of a file's sound, left and right apart when it is `stereo`. Runs off the main thread.
#[napi(catch_unwind)]
pub fn sound_sides(ffmpeg: String, path: String, stereo: bool, per_second: u32) -> AsyncTask<SidesTask> {
    AsyncTask::new(SidesTask { ffmpeg, path, stereo, per_second })
}

// ---- Beats ----

#[napi(object)]
pub struct JsBeats {
    pub bpm: f64,
    /// Seconds to the first beat that sounds like the start of a bar.
    pub first: f64,
    /// 0 (no beat) to 1 (a metronome).
    pub sure: f64,
}

pub struct BeatsTask {
    ffmpeg: String,
    path: String,
}

impl Task for BeatsTask {
    type Output = Option<Beats>;
    type JsValue = Option<JsBeats>;

    fn compute(&mut self) -> Result<Option<Beats>> {
        careful(|| beats::beats(&self.ffmpeg, &self.path).map_err(err))
    }

    fn resolve(&mut self, _env: Env, found: Option<Beats>) -> Result<Option<JsBeats>> {
        Ok(found.map(|b| JsBeats { bpm: b.bpm, first: b.first, sure: b.sure }))
    }
}

/// A file's tempo and first beat, or null if there is nothing to go by. Runs off
/// the main thread.
#[napi(catch_unwind)]
pub fn beats(ffmpeg: String, path: String) -> AsyncTask<BeatsTask> {
    AsyncTask::new(BeatsTask { ffmpeg, path })
}

// ---- Steadying shaky footage ----

#[napi(object)]
pub struct MotionOptions {
    pub ffmpeg: String,
    pub path: String,
    /// The video's own size.
    pub width: u32,
    pub height: u32,
    pub fps_num: i64,
    pub fps_den: i64,
    /// The frames to look at: `first` up to `end`, not included.
    pub first: i64,
    pub end: i64,
}

/// Finds how the camera moved, a few frames at a time. Wait for each call before the next.
#[napi]
pub struct MotionFinder {
    inner: Arc<Mutex<CoreFinder>>,
}

pub struct MotionTask {
    inner: Arc<Mutex<CoreFinder>>,
    count: u32,
}

impl Task for MotionTask {
    type Output = Vec<Step>;
    type JsValue = Float64Array;

    fn compute(&mut self) -> Result<Vec<Step>> {
        careful(|| self.inner.lock().map_err(err)?.next_steps(self.count as usize).map_err(err))
    }

    fn resolve(&mut self, _env: Env, steps: Vec<Step>) -> Result<Float64Array> {
        let numbers = |s: &Step| [s.x, s.y, s.turn, s.grow, f64::from(u8::from(s.cut))];
        Ok(Float64Array::new(steps.iter().flat_map(numbers).collect()))
    }
}

#[napi]
impl MotionFinder {
    #[napi(constructor, catch_unwind)]
    pub fn new(o: MotionOptions) -> Result<Self> {
        let cfg = MotionConfig {
            ffmpeg: o.ffmpeg,
            path: o.path,
            width: o.width,
            height: o.height,
            rate: rate(o.fps_num, o.fps_den)?,
            first: o.first.max(0),
            end: o.end,
        };
        Ok(MotionFinder { inner: Arc::new(Mutex::new(CoreFinder::new(cfg))) })
    }

    /// The next `count` frames, fewer at the end, five numbers each: how far the picture
    /// moved right and down (in picture heights), turned (radians) and grew (logarithm)
    /// since the frame before, and 1 where another shot starts.
    #[napi(catch_unwind)]
    pub fn next(&self, count: u32) -> AsyncTask<MotionTask> {
        AsyncTask::new(MotionTask { inner: self.inner.clone(), count })
    }
}

// ---- Export ----

#[napi(object)]
pub struct ExportOptions {
    pub ffmpeg: String,
    pub output: String,
    /// "h264", "hevc", "prores", "prepared", "mp3" or "wav".
    pub format: String,
    /// "small", "high" or "best".
    pub quality: String,
    /// "processor", or the graphics card `pickEncoder` answered.
    pub encoder: Option<String>,
    /// Frames come as 16-bit floats, and the video keeps 10 bits a color.
    pub deep: Option<bool>,
    pub width: u32,
    pub height: u32,
    pub fps_num: i64,
    pub fps_den: i64,
    /// File holding the mixed sound (raw 48 kHz stereo floats).
    pub audio: Option<String>,
    /// Samples a second in the finished file.
    pub audio_rate: u32,
}

fn export_config(o: ExportOptions) -> Result<ExportConfig> {
    Ok(ExportConfig {
        ffmpeg: o.ffmpeg,
        output: o.output,
        format: Format::parse(&o.format).ok_or_else(|| err("unknown export format"))?,
        quality: Quality::parse(&o.quality).ok_or_else(|| err("unknown export quality"))?,
        encoder: match &o.encoder {
            Some(name) => Encoder::parse(name).ok_or_else(|| err("unknown encoder"))?,
            None => Encoder::Processor,
        },
        deep: o.deep.unwrap_or(false),
        width: o.width,
        height: o.height,
        rate: rate(o.fps_num, o.fps_den)?,
        audio: o.audio,
        audio_rate: o.audio_rate,
    })
}

pub struct PickTask {
    cfg: ExportConfig,
    scratch: String,
}

impl Task for PickTask {
    type Output = Encoder;
    type JsValue = String;

    fn compute(&mut self) -> Result<Encoder> {
        careful(|| Ok(trial::pick_encoder(&self.cfg, &self.scratch)))
    }

    fn resolve(&mut self, _env: Env, e: Encoder) -> Result<String> {
        Ok(e.name().into())
    }
}

/// The graphics card that can make this video, or "processor". Tries it for real,
/// off the main thread, writing (and deleting) the file `scratch`.
#[napi(catch_unwind)]
pub fn pick_encoder(options: ExportOptions, scratch: String) -> Result<AsyncTask<PickTask>> {
    Ok(AsyncTask::new(PickTask { cfg: export_config(options)?, scratch }))
}

/// Writes a finished video, one frame at a time. Wait for each call before the next.
#[napi]
pub struct Exporter {
    inner: Arc<Mutex<CoreExporter>>,
    stopper: Stopper,
}

pub struct ExportTask {
    inner: Arc<Mutex<CoreExporter>>,
    step: ExportStep,
}

enum ExportStep {
    Write(Uint8Array),
    Finish,
}

impl Task for ExportTask {
    type Output = ();
    type JsValue = ();

    fn compute(&mut self) -> Result<()> {
        careful(|| {
            let mut e = self.inner.lock().map_err(err)?;
            match &self.step {
                ExportStep::Write(frame) => e.write(frame).map_err(err),
                ExportStep::Finish => e.finish().map_err(err),
            }
        })
    }

    fn resolve(&mut self, _env: Env, _: ()) -> Result<()> {
        Ok(())
    }
}

#[napi]
impl Exporter {
    #[napi(constructor, catch_unwind)]
    pub fn new(o: ExportOptions) -> Result<Self> {
        let inner = CoreExporter::start(&export_config(o)?).map_err(err)?;
        Ok(Exporter { stopper: inner.stopper(), inner: Arc::new(Mutex::new(inner)) })
    }

    fn task(&self, step: ExportStep) -> AsyncTask<ExportTask> {
        AsyncTask::new(ExportTask { inner: self.inner.clone(), step })
    }

    /// Adds the next frame: RGBA, a byte for each color or a 16-bit float if `deep`.
    #[napi(catch_unwind)]
    pub fn write(&self, frame: Uint8Array) -> AsyncTask<ExportTask> {
        self.task(ExportStep::Write(frame))
    }

    /// Completes the file.
    #[napi(catch_unwind)]
    pub fn finish(&self) -> AsyncTask<ExportTask> {
        self.task(ExportStep::Finish)
    }

    /// Stops right away, even while a frame is stuck, and leaves an unfinished
    /// file to delete.
    #[napi(catch_unwind)]
    pub fn cancel(&self) {
        self.stopper.stop();
    }
}
