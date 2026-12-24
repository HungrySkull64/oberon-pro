//! Writing the finished video. The app draws each frame and hands it over; this
//! feeds them to FFmpeg along with the mixed sound and makes the file.

use crate::deep;
use crate::encoders::Encoder;
use crate::ffmpeg::{self, Running};
use crate::player::{AUDIO_CHANNELS, AUDIO_RATE};
use crate::time::Rate;
use std::io::{self, Read, Write};
use std::process::{ChildStdin, ExitStatus, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::Duration;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Format {
    /// MP4 with H.264 and AAC: plays everywhere.
    H264,
    /// MP4 with HEVC and AAC: about half the size, newer devices.
    Hevc,
    /// MOV with ProRes 422 HQ and uncompressed sound, for more editing.
    ProRes,
    /// MP4 with H.264 that is quick to make and to play, and big: for the preview's own use.
    Prepared,
    /// Sound only.
    Mp3,
    Wav,
}

impl Format {
    pub fn parse(name: &str) -> Option<Format> {
        Some(match name {
            "h264" => Format::H264,
            "hevc" => Format::Hevc,
            "prores" => Format::ProRes,
            "prepared" => Format::Prepared,
            "mp3" => Format::Mp3,
            "wav" => Format::Wav,
            _ => return None,
        })
    }

    pub fn has_video(self) -> bool {
        !matches!(self, Format::Mp3 | Format::Wav)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Quality {
    Small,
    High,
    Best,
}

impl Quality {
    pub fn parse(name: &str) -> Option<Quality> {
        Some(match name {
            "small" => Quality::Small,
            "high" => Quality::High,
            "best" => Quality::Best,
            _ => return None,
        })
    }

    pub(crate) fn pick<T>(self, small: T, high: T, best: T) -> T {
        match self {
            Quality::Small => small,
            Quality::High => high,
            Quality::Best => best,
        }
    }
}

#[derive(Clone, Debug)]
pub struct ExportConfig {
    pub ffmpeg: String,
    pub output: String,
    pub format: Format,
    pub quality: Quality,
    /// What makes the H.264 or HEVC; the other formats don't use it.
    pub encoder: Encoder,
    /// Pictures come with, and the video keeps, 10 bits a color. ProRes does either way;
    /// H.264 stays at 8, which plays everywhere.
    pub deep: bool,
    pub width: u32,
    pub height: u32,
    pub rate: Rate,
    /// The mixed sound: raw 48 kHz stereo 32-bit float samples. None for a silent video.
    pub audio: Option<String>,
    /// Samples a second in the finished file.
    pub audio_rate: u32,
}

/// What FFmpeg is asked to do, after the program name.
pub fn args(c: &ExportConfig) -> Vec<String> {
    let mut a: Vec<String> = Vec::new();
    let mut add = |list: &[&str]| a.extend(list.iter().map(|s| s.to_string()));
    let video = c.format.has_video();
    add(&["-loglevel", "error", "-y"]);
    if video {
        let (size, rate) = (format!("{}x{}", c.width, c.height), format!("{}/{}", c.rate.num, c.rate.den));
        add(&[
            "-f",
            "rawvideo",
            "-pix_fmt",
            deep::pixel_format(c.deep),
            "-video_size",
            &size,
            "-framerate",
            &rate,
            "-i",
            "pipe:0",
        ]);
    }
    if let Some(sound) = &c.audio {
        add(&["-f", "f32le", "-ar", &AUDIO_RATE.to_string(), "-ac", &AUDIO_CHANNELS.to_string(), "-i", sound]);
    }
    // Picture first: some sites expect it to be the file's first track.
    if video {
        // HD colour (BT.709), and say so in the file, so players show the same colours.
        let pixels = if c.format == Format::ProRes { "yuv422p10le" } else { c.encoder.pixels(c.deep) };
        let colour = format!(
            "scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format={pixels},setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709"
        );
        add(&["-map", "0:v", "-vf", &colour]);
        add(&["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]);
    }
    if c.audio.is_some() {
        add(&["-map", if video { "1:a" } else { "0:a" }, "-ar", &c.audio_rate.to_string()]);
    }
    let sound_rate = c.quality.pick("160k", "256k", "320k");
    match c.format {
        Format::H264 => {
            add(&c.encoder.args(c.format, c.quality, c.deep));
            add(&["-profile:v", "high", "-c:a", "aac", "-b:a", sound_rate, "-movflags", "+faststart"]);
        }
        Format::Hevc => {
            add(&c.encoder.args(c.format, c.quality, c.deep));
            // Apple players only open HEVC marked hvc1.
            add(&["-tag:v", "hvc1", "-c:a", "aac", "-b:a", sound_rate, "-movflags", "+faststart"]);
        }
        Format::ProRes => add(&["-c:v", "prores_ks", "-profile:v", "3", "-vendor", "apl0", "-c:a", "pcm_s24le"]),
        Format::Prepared => {
            add(&["-c:v", "libx264", "-preset", "ultrafast", "-tune", "fastdecode", "-crf", "14", "-g", "15"]);
            add(&["-c:a", "aac"]);
        }
        Format::Mp3 => add(&["-c:a", "libmp3lame", "-b:a", sound_rate]),
        Format::Wav => add(&["-c:a", "pcm_s24le"]),
    }
    add(&[&c.output]);
    a
}

/// Stops an export from anywhere, also while a frame is stuck on its way in.
#[derive(Clone)]
pub struct Stopper(Arc<Mutex<Running>>);

impl Stopper {
    fn proc(&self) -> MutexGuard<'_, Running> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Stops right away, leaving an unfinished file for the caller to delete.
    pub fn stop(&self) {
        let mut proc = self.proc();
        let _ = proc.0.kill();
        let _ = proc.0.wait();
    }

    /// Waits for FFmpeg to end by itself, leaving room for `stop`.
    fn wait(&self) -> io::Result<ExitStatus> {
        loop {
            if let Some(status) = self.proc().0.try_wait()? {
                return Ok(status);
            }
            thread::sleep(Duration::from_millis(5));
        }
    }
}

/// An export in progress. Dropping it before `finish` stops FFmpeg.
pub struct Exporter {
    proc: Stopper,
    stdin: Option<ChildStdin>,
    errors: Option<JoinHandle<String>>,
    frame_bytes: usize,
    /// For deep pictures: the last one, as FFmpeg takes it.
    deep: Option<Vec<u8>>,
}

impl Exporter {
    pub fn start(cfg: &ExportConfig) -> io::Result<Exporter> {
        let bad = |m: &str| io::Error::new(io::ErrorKind::InvalidInput, m);
        if cfg.format.has_video() && (cfg.width == 0 || cfg.height == 0 || cfg.width % 2 == 1 || cfg.height % 2 == 1) {
            return Err(bad("export size must be even and above zero"));
        }
        if !cfg.format.has_video() && cfg.audio.is_none() {
            return Err(bad("there is no sound to export"));
        }
        if cfg.deep && matches!(cfg.format, Format::H264 | Format::Prepared) {
            return Err(bad("H.264 is made with 8 bits a color"));
        }
        let mut cmd = ffmpeg::command(&cfg.ffmpeg);
        cmd.args(args(cfg)).stdout(Stdio::null()).stderr(Stdio::piped());
        if cfg.format.has_video() {
            cmd.stdin(Stdio::piped());
        }
        let mut proc = Running(cmd.spawn()?);
        let stdin = proc.0.stdin.take();
        let mut err = proc.0.stderr.take().unwrap();
        let errors = thread::Builder::new().name("oberon-export-log".into()).spawn(move || {
            let mut text = Vec::new();
            let _ = err.read_to_end(&mut text);
            String::from_utf8_lossy(&text).into_owned()
        })?;
        let proc = Stopper(Arc::new(Mutex::new(proc)));
        let frame_bytes = cfg.width as usize * cfg.height as usize * deep::bytes_per_pixel(cfg.deep);
        Ok(Exporter { proc, stdin, errors: Some(errors), frame_bytes, deep: cfg.deep.then(Vec::new) })
    }

    /// Adds the next frame, RGBA (16-bit floats if deep). Waits while FFmpeg is busy.
    pub fn write(&mut self, frame: &[u8]) -> io::Result<()> {
        if frame.len() != self.frame_bytes {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "frame is the wrong size"));
        }
        let Some(pipe) = self.stdin.as_mut() else {
            return Err(io::Error::other("this export takes no pictures"));
        };
        let frame = match &mut self.deep {
            Some(ready) => {
                deep::from_window(frame, ready);
                ready
            }
            None => frame,
        };
        if pipe.write_all(frame).is_err() {
            // FFmpeg stopped early (a full disk, say): its own words explain why.
            self.stdin = None;
            let _ = self.proc.wait();
            return Err(self.failure());
        }
        Ok(())
    }

    /// Ends the file and waits for it to be complete.
    pub fn finish(&mut self) -> io::Result<()> {
        self.stdin = None;
        if self.proc.wait()?.success() {
            Ok(())
        } else {
            Err(self.failure())
        }
    }

    pub fn stopper(&self) -> Stopper {
        self.proc.clone()
    }

    fn failure(&mut self) -> io::Error {
        let text = self.errors.take().and_then(|t| t.join().ok()).unwrap_or_default();
        let text = text.trim();
        // The first line is the cause; the rest is what followed from it.
        let first = text.lines().next().unwrap_or("FFmpeg stopped unexpectedly");
        // Drop its "[mp4 @ 0x55d0]" labels.
        io::Error::other(first.rsplit_once("] ").map_or(first, |(_, words)| words).to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg(format: Format) -> ExportConfig {
        ExportConfig {
            ffmpeg: "ffmpeg".into(),
            output: "out.mp4".into(),
            format,
            quality: Quality::High,
            encoder: Encoder::Processor,
            deep: false,
            width: 1080,
            height: 1920,
            rate: Rate { num: 30000, den: 1001 },
            audio: Some("mix.f32".into()),
            audio_rate: 48000,
        }
    }

    #[test]
    fn mp4_takes_pictures_then_sound() {
        let a = args(&cfg(Format::H264)).join(" ");
        assert!(
            a.contains(
                "-video_size 1080x1920 -framerate 30000/1001 -i pipe:0 -f f32le -ar 48000 -ac 2 -i mix.f32 -map 0:v"
            ),
            "{a}"
        );
        assert!(a.contains("-color_range tv -map 1:a"), "{a}");
        assert!(a.contains("+faststart") && a.ends_with("out.mp4"));
    }

    #[test]
    fn sound_only_has_no_pictures() {
        let a = args(&cfg(Format::Wav)).join(" ");
        assert!(!a.contains("pipe:0") && a.contains("-map 0:a"), "{a}");
    }

    #[test]
    fn refuses_nothing_to_export() {
        assert!(Exporter::start(&ExportConfig { audio: None, ..cfg(Format::Mp3) }).is_err());
        assert!(Exporter::start(&ExportConfig { width: 1081, ..cfg(Format::H264) }).is_err());
    }
}
