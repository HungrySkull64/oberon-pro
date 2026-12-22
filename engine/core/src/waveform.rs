//! Waveforms: how loud a clip's sound is over time, for drawing on the timeline.

use crate::ffmpeg;
use std::io::Read;

/// Sound is read at this rate for waveforms: plenty for a picture of loudness.
const RATE: u32 = 8_000;

/// The loudest point (0..1) in each 1/`per_second` slice of the file's first
/// sound track, mixed to mono.
pub fn peaks(ffmpeg_path: &str, path: &str, per_second: u32) -> Result<Vec<f32>, String> {
    let per_second = per_second.clamp(1, 1000);
    let mut cmd = ffmpeg::background_command(ffmpeg_path);
    cmd.args(["-loglevel", "error", "-i"]).arg(path).args([
        "-map",
        "0:a:0",
        "-vn",
        "-sn",
        "-ac",
        "1",
        "-ar",
        &RATE.to_string(),
        "-f",
        "s16le",
        "pipe:1",
    ]);
    let mut proc = ffmpeg::spawn(cmd).map_err(|e| format!("could not run FFmpeg: {e}"))?;
    let mut out = proc.0.stdout.take().unwrap();
    let bucket = (RATE / per_second) as usize;
    let mut peaks = Vec::new();
    let mut bytes = Vec::new();
    out.read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    let (mut peak, mut count) = (0i32, 0usize);
    for p in bytes.as_chunks::<2>().0 {
        peak = peak.max((i16::from_le_bytes(*p) as i32).abs());
        count += 1;
        if count == bucket {
            peaks.push(peak as f32 / 32768.0);
            peak = 0;
            count = 0;
        }
    }
    if count > 0 {
        peaks.push(peak as f32 / 32768.0);
    }
    Ok(peaks)
}
