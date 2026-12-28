//! Playing a clip: video frames and audio, decoded ahead on their own threads,
//! plus exact single frames for scrubbing and frame stepping.
//!
//! The app owns the clock (the sound card's, when there is sound): it asks for
//! the frame that belongs at a time with `frame_at`, and pulls sound with
//! `read_audio` to keep its audio queue full.

mod backwards;
mod smooth;

use crate::deep;
use crate::ffmpeg::{self, Output, Reader, Running};
use crate::time::Rate;
use smooth::Moments;
pub(crate) use smooth::{place_of, shape_of};
use std::io::{self, Read};
use std::sync::mpsc::{channel, sync_channel, Receiver, Sender, TryRecvError};
use std::sync::{Arc, Mutex};
use std::thread;

/// Sound always comes out as 48 kHz stereo 32-bit float, interleaved.
pub const AUDIO_RATE: u32 = 48_000;
pub const AUDIO_CHANNELS: usize = 2;
/// Frames decoded ahead of the playhead (about half a second at 30 fps), fewer
/// for big export frames so they don't fill the memory.
const VIDEO_AHEAD: usize = 16;
const VIDEO_AHEAD_BYTES: usize = 128 << 20;
/// Sound decoded ahead, in chunks of 1024 sample frames (about 2.7 s).
const AUDIO_AHEAD: usize = 128;
const AUDIO_CHUNK: usize = 1024 * AUDIO_CHANNELS;

/// One decoded picture, RGBA: a byte for each, or a 16-bit float if it is `deep`.
pub struct Frame {
    /// Time in the clip, in seconds.
    pub time: f64,
    pub index: i64,
    pub data: Vec<u8>,
}

#[derive(Clone, Debug)]
pub struct PlayerConfig {
    pub ffmpeg: String,
    pub path: String,
    /// Preview size; the picture is scaled to fit it.
    pub width: u32,
    pub height: u32,
    pub rate: Rate,
    pub has_video: bool,
    pub has_audio: bool,
    /// A still picture (PNG, JPEG...): shown for as long as the clip lasts.
    pub still: bool,
    /// Scale with more care, for export.
    pub fine: bool,
    /// Keep more than 8 bits a color (deep.rs).
    pub deep: bool,
    /// The file's brightness runs over every value (see `VideoInfo`).
    pub full_range: bool,
    /// Leave the pixels as FFmpeg gives them, to work on them before the window gets them.
    pub raw: bool,
}

impl PlayerConfig {
    pub(crate) fn frame_bytes(&self) -> usize {
        self.width as usize * self.height as usize * deep::bytes_per_pixel(self.deep)
    }

    /// Reads one whole picture and makes it ready for the window.
    pub(crate) fn read_frame(&self, from: &mut impl Read, data: &mut [u8]) -> io::Result<()> {
        from.read_exact(data)?;
        if !self.raw {
            self.finish(data);
        }
        Ok(())
    }

    /// Makes raw pixels ready for the window.
    pub(crate) fn finish(&self, data: &mut [u8]) {
        if self.deep {
            deep::to_window(data, self.full_range);
        }
    }
}

struct VideoStream {
    /// The FFmpeg decoding it. Its reading thread may start another; None once stopped.
    proc: SharedProcess,
    frames: Receiver<Frame>,
    /// Used-up frames go back to the reading thread to be filled again: asking
    /// the system for fresh memory for every big frame is slow.
    spare: Sender<Vec<u8>>,
    /// A frame read but not yet due.
    next: Option<Frame>,
    /// A due frame `frame_ready` found, waiting to be taken.
    due: Option<Frame>,
    /// The newest frame that has come due.
    last: i64,
    /// Playing backwards: frames come with falling numbers.
    back: bool,
    ended: bool,
    /// Pictures drawn for these moments, whose numbers count them, instead of the clip's own.
    moments: Option<Moments>,
}

impl VideoStream {
    /// The number of the frame that shows at `time`.
    fn number_at(&self, rate: Rate, time: f64) -> i64 {
        self.moments.as_ref().map_or_else(|| frame_number(rate, time), |m| m.number_at(time))
    }

    /// Has frame `index` come up by the time frame `want` shows?
    fn is_due(&self, index: i64, want: i64) -> bool {
        if self.back {
            index >= want
        } else {
            index <= want
        }
    }

    /// The next frame, if one has been read. `ended` says whether more will come.
    fn take_next(&mut self) -> Option<Frame> {
        if self.next.is_some() {
            return self.next.take();
        }
        match self.frames.try_recv() {
            Ok(f) => Some(f),
            Err(TryRecvError::Empty) => None,
            Err(TryRecvError::Disconnected) => {
                self.ended = true;
                None
            }
        }
    }
}

fn frames_ahead(size: usize) -> usize {
    (VIDEO_AHEAD_BYTES / size).clamp(3, VIDEO_AHEAD)
}

type SharedProcess = Arc<Mutex<Option<Running>>>;

impl Drop for VideoStream {
    fn drop(&mut self) {
        // Stops FFmpeg, and tells the reading thread not to start another.
        self.proc.lock().unwrap().take();
    }
}

struct AudioStream {
    _proc: Running,
    chunks: Receiver<Vec<f32>>,
    ended: bool,
}

pub struct Player {
    cfg: PlayerConfig,
    video: Option<VideoStream>,
    audio: Option<AudioStream>,
}

pub(crate) fn scale_filter(cfg: &PlayerConfig) -> String {
    let (w, h) = (cfg.width, cfg.height);
    let flags = if cfg.fine { "bicubic+accurate_rnd+full_chroma_int" } else { "bilinear" };
    let pixels = deep::pixel_format(cfg.deep);
    // Fit inside w x h, keep the shape. The rest is see-through, so a picture
    // on a higher track shows the one below around its edges.
    format!("scale={w}:{h}:force_original_aspect_ratio=decrease:flags={flags},format={pixels},pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=black@0")
}

/// Frames read before the one wanted, which may start a little earlier than its number says.
const READ_BEFORE: i64 = 3;

/// Reading a video from frame `first` on: the time to go to, and the filter that numbers
/// its pictures by their time. Phones and screen recorders don't space theirs evenly: this
/// way a number is the same picture wherever reading starts, which what is drawn over it
/// relies on (src/main/frame-numbers.js does the same).
pub(crate) fn read_from(rate: Rate, first: i64) -> (String, String) {
    let early = first.clamp(0, READ_BEFORE);
    let filter = format!("fps=fps={}/{}:start_time=0:round=near,trim=start_frame={early}", rate.num, rate.den);
    (ffmpeg::seconds_arg(rate.frame_seconds(first - early)), filter)
}

/// FFmpeg writing the clip's pictures from frame `first` on, one after another: `count`
/// of them, or all.
fn video_command(cfg: &PlayerConfig, first: i64, count: Option<i64>, hardware: bool) -> Reader {
    let (from, steady) = read_from(cfg.rate, first);
    let mut cmd = ffmpeg::command(&cfg.ffmpeg);
    cmd.args(["-loglevel", "error"]);
    if !cfg.still {
        if hardware {
            // Decode on the graphics card when there is one that can.
            cmd.args(["-hwaccel", "auto"]);
        }
        cmd.args(["-ss", &from]);
    }
    // A still picture is one frame, shown over and over.
    let again = if cfg.still { "loop=loop=-1:size=1," } else { "" };
    let filter = format!("{again}{steady},{}", scale_filter(cfg));
    ffmpeg::add_input(&mut cmd, &cfg.path);
    if let Some(count) = count {
        cmd.args(["-frames:v", &count.to_string()]);
    }
    cmd.args(["-map", "0:v:0", "-an", "-sn", "-vf", &filter]).args([
        "-fps_mode",
        "passthrough",
        "-f",
        "rawvideo",
        "-pix_fmt",
        deep::pixel_format(cfg.deep),
        "pipe:1",
    ]);
    cmd
}

/// Swaps a stream's FFmpeg for another and returns its output, unless the stream
/// has been stopped meanwhile.
fn restart(shared: &SharedProcess, cmd: Reader) -> Option<Output> {
    let mut proc = shared.lock().unwrap();
    proc.as_ref()?;
    let mut running = ffmpeg::spawn(cmd).ok()?;
    let out = running.take_output();
    *proc = Some(running);
    out
}

/// The number of the frame of a clip that shows at `time` seconds.
fn frame_number(rate: Rate, time: f64) -> i64 {
    rate.ticks_to_frame(crate::time::seconds_to_ticks(time))
}

/// Decodes from frame `first` on.
fn start_video(cfg: &PlayerConfig, first: i64) -> io::Result<VideoStream> {
    let rate = cfg.rate;
    let mut running = ffmpeg::spawn(video_command(cfg, first, None, true))?;
    let mut out = running.take_output().unwrap();
    let proc: SharedProcess = Arc::new(Mutex::new(Some(running)));
    let size = cfg.frame_bytes();
    let (tx, rx) = sync_channel(frames_ahead(size));
    let (spare, spares) = channel::<Vec<u8>>();
    let (cfg, shared) = (cfg.clone(), proc.clone());
    thread::Builder::new().name("oberon-video".into()).spawn(move || {
        let mut index = first;
        let mut retried = cfg.still;
        loop {
            let mut data = spares.try_recv().unwrap_or_else(|_| vec![0u8; size]);
            if cfg.read_frame(&mut out, &mut data).is_err() {
                // Some computers offer hardware decoding that then gives no
                // pictures at all: try once more without it.
                if index > first || retried {
                    break;
                }
                retried = true;
                match restart(&shared, video_command(&cfg, first, None, false)) {
                    Some(again) => out = again,
                    None => break,
                }
                continue;
            }
            if tx.send(Frame { time: rate.frame_seconds(index), index, data }).is_err() {
                break;
            }
            index += 1;
        }
    })?;
    Ok(VideoStream {
        proc,
        frames: rx,
        spare,
        next: None,
        due: None,
        last: first - 1,
        back: false,
        ended: false,
        moments: None,
    })
}

impl Player {
    pub fn new(cfg: PlayerConfig) -> Player {
        Player { cfg, video: None, audio: None }
    }

    pub fn config(&self) -> &PlayerConfig {
        &self.cfg
    }

    /// Starts decoding from `time` seconds. Anything already decoding stops.
    pub fn start(&mut self, time: f64) -> io::Result<()> {
        self.stop();
        let first = frame_number(self.cfg.rate, time);
        if self.cfg.has_video {
            self.video = Some(start_video(&self.cfg, first)?);
        }
        if self.cfg.has_audio {
            self.audio = Some(self.start_audio(time)?);
        }
        Ok(())
    }

    /// Starts decoding pictures from `time` seconds back to the clip's start: ask for them
    /// with falling times. There is no sound.
    pub fn start_back(&mut self, time: f64) -> io::Result<()> {
        self.stop();
        let first = frame_number(self.cfg.rate, time).max(0);
        if self.cfg.has_video {
            self.video = Some(backwards::start(&self.cfg, first)?);
        }
        Ok(())
    }

    /// Starts drawing the pictures for these times (rising, or falling to go backwards), also
    /// those between two frames of the clip, so that slow motion is smooth. Ask for them in
    /// that order. There is no sound.
    pub fn start_smooth(&mut self, times: Vec<f64>) -> io::Result<()> {
        self.stop();
        if self.cfg.has_video && !times.is_empty() {
            self.video = Some(smooth::start(&self.cfg, times)?);
        }
        Ok(())
    }

    pub fn stop(&mut self) {
        self.video = None;
        self.audio = None;
    }

    fn start_audio(&self, time: f64) -> io::Result<AudioStream> {
        let mut cmd = ffmpeg::command(&self.cfg.ffmpeg);
        cmd.args(["-loglevel", "error", "-ss", &ffmpeg::seconds_arg(time)]);
        ffmpeg::add_input(&mut cmd, &self.cfg.path);
        cmd.args(["-map", "0:a:0", "-vn", "-sn", "-ac", "2", "-ar", &AUDIO_RATE.to_string(), "-f", "f32le", "pipe:1"]);
        let mut proc = ffmpeg::spawn(cmd)?;
        let mut out = proc.take_output().unwrap();
        let (tx, rx) = sync_channel(AUDIO_AHEAD);
        thread::Builder::new().name("oberon-audio".into()).spawn(move || {
            let mut bytes = vec![0u8; AUDIO_CHUNK * 4];
            loop {
                // Read a whole chunk, or what's left at the end.
                let mut filled = 0;
                while filled < bytes.len() {
                    match out.read(&mut bytes[filled..]) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => filled += n,
                    }
                }
                let usable = filled - filled % (4 * AUDIO_CHANNELS);
                if usable == 0 {
                    break;
                }
                let chunk = bytes[..usable].as_chunks::<4>().0.iter().map(|b| f32::from_le_bytes(*b)).collect();
                if tx.send(chunk).is_err() || usable < bytes.len() {
                    break;
                }
            }
        })?;
        Ok(AudioStream { _proc: proc, chunks: rx, ended: false })
    }

    /// The newest decoded frame due at `time`, skipping late ones. None when the
    /// frame on screen is still the right one, or decoding hasn't caught up.
    pub fn frame_at(&mut self, time: f64) -> Option<Frame> {
        let v = self.video.as_mut()?;
        let want = v.number_at(self.cfg.rate, time);
        if let Some(m) = &v.moments {
            m.shown(want);
        }
        let mut due: Option<Frame> = v.due.take();
        while let Some(f) = v.take_next() {
            let by_number = v.back || v.moments.is_some();
            let is_due = if by_number { v.is_due(f.index, want) } else { f.time <= time };
            if is_due {
                v.last = f.index;
                if let Some(late) = due.replace(f) {
                    let _ = v.spare.send(late.data);
                }
            } else {
                v.next = Some(f);
                break;
            }
        }
        due
    }

    /// Like `frame_at`, but copies the picture into `target` (the same size as a
    /// frame) and says whether there was a new one.
    pub fn copy_frame_at(&mut self, time: f64, target: &mut [u8]) -> bool {
        let Some(f) = self.frame_at(time) else { return false };
        if target.len() != f.data.len() {
            return false;
        }
        target.copy_from_slice(&f.data);
        if let Some(v) = &self.video {
            let _ = v.spare.send(f.data);
        }
        true
    }

    /// True once `frame_at(time)` is sure to give the right frame (or None because
    /// the last one given still is). Export waits for this; playback can't.
    pub fn frame_ready(&mut self, time: f64) -> bool {
        let Some(v) = self.video.as_mut() else { return true };
        if let Some(m) = &v.moments {
            m.waited_for();
        }
        let want = v.number_at(self.cfg.rate, time);
        // The frame last shown is still before the one wanted, and so may the next one be.
        while v.last != want && v.is_due(v.last, want) && v.next.as_ref().is_none_or(|f| v.is_due(f.index, want)) {
            let Some(f) = v.take_next() else { return v.ended };
            if v.is_due(f.index, want) {
                v.last = f.index;
                if let Some(late) = v.due.replace(f) {
                    let _ = v.spare.send(late.data);
                }
            } else {
                v.next = Some(f);
            }
        }
        true
    }

    /// True once a started video has a frame ready (used to start the clock
    /// only when the picture can keep up).
    pub fn video_ready(&mut self) -> bool {
        match self.video.as_mut() {
            None => true,
            Some(v) => {
                if v.next.is_none() {
                    if let Ok(f) = v.frames.try_recv() {
                        v.next = Some(f);
                    }
                }
                v.next.is_some() || v.ended
            }
        }
    }

    /// Up to `max` decoded samples (interleaved stereo), only what is ready now.
    pub fn read_audio(&mut self, max: usize) -> Vec<f32> {
        let mut out = Vec::new();
        let Some(a) = self.audio.as_mut() else { return out };
        while out.len() + AUDIO_CHUNK <= max.max(AUDIO_CHUNK) {
            match a.chunks.try_recv() {
                Ok(chunk) => out.extend_from_slice(&chunk),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => {
                    a.ended = true;
                    break;
                }
            }
        }
        out
    }

    /// True when everything started has played out.
    pub fn ended(&self) -> bool {
        let v = self.video.as_ref().is_none_or(|v| v.ended && v.next.is_none() && v.due.is_none());
        let a = self.audio.as_ref().is_none_or(|a| a.ended);
        (self.video.is_some() || self.audio.is_some()) && v && a
    }
}
