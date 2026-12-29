//! Finding out what a media file holds, from FFmpeg's own description of it.

use crate::ffmpeg;
use crate::time::Rate;
use regex::Regex;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, ErrorKind, Read};
use std::sync::OnceLock;

#[derive(Clone, Debug, PartialEq)]
pub struct MediaInfo {
    /// Length in seconds, if known.
    pub duration: Option<f64>,
    pub video: Option<VideoInfo>,
    pub audio: Option<AudioInfo>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct VideoInfo {
    pub codec: String,
    /// Size as shown, after the rotation phones record (a vertical phone clip is taller than wide).
    pub width: u32,
    pub height: u32,
    pub rate: Rate,
    /// Clockwise rotation FFmpeg applies when decoding: 0, 90, 180 or 270.
    pub rotation: u32,
    /// Its brightness runs over every value (0 to 255), as some cameras record it.
    pub full_range: bool,
    /// Bits a color: 8, or 10 and more from better cameras.
    pub depth: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct AudioInfo {
    pub codec: String,
    pub sample_rate: u32,
    pub channels: String,
}

/// Probes `path` with the FFmpeg program at `ffmpeg`. What it says when that fails is for
/// the person to read.
pub fn probe(ffmpeg_path: &str, path: &str) -> Result<MediaInfo, String> {
    can_be_read(path)?;
    let text = words_about(ffmpeg_path, path)?;
    let mut info = parse(&text).ok_or_else(|| why_not(&text).to_string())?;
    if info.duration.is_none() && !is_picture(&text) {
        info.duration = measured(ffmpeg_path, path);
    }
    Ok(info)
}

/// Says why if the file can't even be opened.
fn can_be_read(path: &str) -> Result<(), String> {
    let about = std::fs::metadata(path).and_then(|about| std::fs::File::open(path).map(|_| about));
    match about {
        Err(e) if e.kind() == ErrorKind::NotFound => Err("This file isn't there any more".into()),
        Err(e) if e.kind() == ErrorKind::PermissionDenied => {
            Err("This computer doesn't let the app open this file".into())
        }
        Err(e) => Err(format!("This file can't be opened: {e}")),
        Ok(about) if about.is_dir() => Err("This is a folder, not a file".into()),
        Ok(about) if about.len() == 0 => Err("This file is empty".into()),
        Ok(_) => Ok(()),
    }
}

/// Why nothing could be made of FFmpeg's description.
fn why_not(text: &str) -> &'static str {
    if text.lines().any(|line| line.trim_start().starts_with("Stream #")) {
        "There is no picture or sound in this file that can be used"
    } else {
        "This file is damaged, only partly copied, or of a kind that can't be read"
    }
}

fn is_picture(text: &str) -> bool {
    static PICTURE: OnceLock<Regex> = OnceLock::new();
    re(&PICTURE, r"(?m)^Input #0, (image2|[a-z0-9]+_pipe),").is_match(text)
}

/// The length of a file that doesn't tell, as those from web recorders: found by going
/// through all of it, without decoding. None if its pictures have no times either.
fn measured(ffmpeg_path: &str, path: &str) -> Option<f64> {
    let mut cmd = ffmpeg::command(ffmpeg_path);
    cmd.args(["-loglevel", "error"]);
    ffmpeg::add_input(&mut cmd, path);
    cmd.args(["-map", "0:v:0?", "-map", "0:a:0?", "-c", "copy", "-f", "framecrc", "pipe:1"]);
    let mut running = ffmpeg::spawn(cmd).ok()?;
    last_end(BufReader::new(running.take_output()?))
}

/// Where the last of the packets ends, in seconds, from FFmpeg's list of them. It has the unit
/// of a stream's times ("#tb 0: 1/1000"), and for a packet "stream, order, time, length, …".
fn last_end(list: impl BufRead) -> Option<f64> {
    let mut units: HashMap<String, f64> = HashMap::new();
    let mut end = 0.0_f64;
    for line in list.lines().map_while(Result::ok) {
        if let Some((stream, unit)) = line.strip_prefix("#tb ").and_then(|l| l.split_once(": ")) {
            let (num, den) = unit.split_once('/')?;
            units.insert(stream.into(), num.trim().parse::<f64>().ok()? / den.trim().parse::<f64>().ok()?);
        } else if !line.starts_with('#') {
            let mut parts = line.split(',').map(str::trim);
            let unit = parts.next().and_then(|stream| units.get(stream))?;
            let (time, long) = (parts.nth(1)?.parse::<i64>().ok()?, parts.next()?.parse::<i64>().ok()?);
            end = end.max((time as f64 + long as f64) * unit);
        }
    }
    (end > 0.0 && end.is_finite()).then_some(end)
}

/// How FFmpeg describes the file.
fn words_about(ffmpeg_path: &str, path: &str) -> Result<String, String> {
    let mut cmd = ffmpeg::command(ffmpeg_path);
    ffmpeg::add_input(&mut cmd, path);
    let mut running = ffmpeg::describe(cmd).map_err(|e| format!("FFmpeg can't be started: {e}"))?;
    let mut words = Vec::new();
    running.take_output().unwrap().read_to_end(&mut words).map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&words).into_owned())
}

fn re(cell: &'static OnceLock<Regex>, pattern: &str) -> &'static Regex {
    cell.get_or_init(|| Regex::new(pattern).unwrap())
}

/// Reads FFmpeg's `-i` description. A file's own title and comments are in there too, so
/// only lines that start as FFmpeg's do count. Returns None when it holds no audio or video.
pub fn parse(text: &str) -> Option<MediaInfo> {
    static DURATION: OnceLock<Regex> = OnceLock::new();
    static STREAM: OnceLock<Regex> = OnceLock::new();
    static SIZE: OnceLock<Regex> = OnceLock::new();
    static FPS: OnceLock<Regex> = OnceLock::new();
    static TBR: OnceLock<Regex> = OnceLock::new();
    static HZ: OnceLock<Regex> = OnceLock::new();
    static ROTATION: OnceLock<Regex> = OnceLock::new();

    let duration =
        re(&DURATION, r"(?m)^\s*Duration: ([0-9]+):([0-9]{2}):([0-9]{2}(?:\.[0-9]+)?)").captures(text).and_then(|c| {
            let part = |i: usize| c[i].parse::<f64>().ok();
            Some(part(1)? * 3600.0 + part(2)? * 60.0 + part(3)?)
        });

    let mut video = None;
    let mut audio = None;
    let lines: Vec<&str> = text.lines().collect();
    for (i, line) in lines.iter().enumerate() {
        let Some(c) = re(&STREAM, r"^\s*Stream #[0-9]+:[0-9]+.*?: (Video|Audio): ([A-Za-z0-9_]+)").captures(line)
        else {
            continue;
        };
        let codec = c[2].to_string();
        if &c[1] == "Video" && video.is_none() {
            // Cover art inside music files is a "video" stream too; skip it.
            if line.contains("(attached pic)") {
                continue;
            }
            let Some(size) = re(&SIZE, r", ([1-9][0-9]{0,4})x([1-9][0-9]{0,4})\b").captures(line) else { continue };
            let (mut width, mut height): (u32, u32) = (size[1].parse().ok()?, size[2].parse().ok()?);
            let fps = re(&FPS, r"([0-9.]+) fps").captures(line).or_else(|| re(&TBR, r"([0-9.]+)k? tbr").captures(line));
            let rate =
                fps.and_then(|f| f[1].parse::<f64>().ok()).map(rate_from_fps).unwrap_or(Rate { num: 30, den: 1 });
            // Rotation sits in the stream's side data, on the lines after it.
            let mut rotation = 0;
            for next in lines.iter().skip(i + 1).take(12) {
                if next.trim_start().starts_with("Stream #") {
                    break;
                }
                if let Some(r) = re(&ROTATION, r"rotation of (-?[0-9.]+) degrees").captures(next) {
                    let deg = r[1].parse::<f64>().unwrap_or(0.0).round() as i32;
                    // FFmpeg reports the display matrix angle (counter-clockwise).
                    rotation = (-deg).rem_euclid(360) as u32;
                }
            }
            if rotation == 90 || rotation == 270 {
                std::mem::swap(&mut width, &mut height);
            }
            let full_range = line.contains("(pc");
            video = Some(VideoInfo { codec, width, height, rate, rotation, full_range, depth: depth_of(line) });
        } else if &c[1] == "Audio" && audio.is_none() {
            let sample_rate = re(&HZ, r"([0-9]+) Hz").captures(line).and_then(|h| h[1].parse().ok()).unwrap_or(48_000);
            let channels =
                line.split(" Hz, ").nth(1).and_then(|s| s.split(',').next()).unwrap_or("").trim().to_string();
            audio = Some(AudioInfo { codec, sample_rate, channels });
        }
    }
    if video.is_none() && audio.is_none() {
        return None;
    }
    Some(MediaInfo { duration, video, audio })
}

/// Bits a color, from the name of a stream's pixels: "yuv420p10le". Only pixels that take
/// more than a byte have an order of bytes (le, be) in theirs.
fn depth_of(line: &str) -> u32 {
    static PIXELS: OnceLock<Regex> = OnceLock::new();
    let found = re(&PIXELS, r", [a-z][a-z0-9]*?([0-9]+)[lb]e\b").captures(line);
    // The last digits are the bits of one color, or of all of them together.
    match found.and_then(|c| c[1].parse::<u32>().ok()).map_or(0, |n| n % 100) {
        n @ (9 | 10 | 12 | 14 | 16) => n,
        20 | 30 => 10,
        36 => 12,
        32 | 48 | 64 => 16,
        _ => 8,
    }
}

/// FFmpeg prints rates rounded (29.97, 23.98); turn them back into exact fractions.
pub fn rate_from_fps(fps: f64) -> Rate {
    for (num, den) in [(24000, 1001), (30000, 1001), (60000, 1001), (120000, 1001)] {
        if (fps - num as f64 / den as f64).abs() < 0.006 {
            return Rate { num, den };
        }
    }
    if (fps - fps.round()).abs() < 0.001 && fps >= 1.0 {
        return Rate { num: fps.round() as i64, den: 1 };
    }
    Rate { num: (fps * 1000.0).round().max(1.0) as i64, den: 1000 }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PHONE: &str = "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'IMG_0001.MOV':
  Duration: 00:00:12.53, start: 0.000000, bitrate: 15990 kb/s
  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv, bt709), 1920x1080, 15834 kb/s, 29.97 fps, 29.97 tbr, 600 tbn (default)
      Metadata:
        handler_name    : Core Media Video
      Side data:
        displaymatrix: rotation of -90.00 degrees
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, stereo, fltp, 125 kb/s (default)
At least one output file must be specified";

    #[test]
    fn reads_a_vertical_phone_clip() {
        let info = parse(PHONE).unwrap();
        assert!((info.duration.unwrap() - 12.53).abs() < 1e-9);
        let v = info.video.unwrap();
        assert_eq!((v.width, v.height, v.rotation), (1080, 1920, 90));
        assert_eq!(v.rate, Rate { num: 30000, den: 1001 });
        assert_eq!(v.codec, "hevc");
        assert!(!v.full_range);
        assert!(parse(&PHONE.replace("(tv, bt709)", "(pc, bt709)")).unwrap().video.unwrap().full_range);
        let a = info.audio.unwrap();
        assert_eq!((a.sample_rate, a.channels.as_str(), a.codec.as_str()), (44100, "stereo", "aac"));
    }

    #[test]
    fn bits_a_color() {
        for (pixels, bits) in [
            ("yuv420p", 8),
            ("yuvj420p", 8),
            ("rgb565le", 8),
            ("yuv420p10le", 10),
            ("p010le", 10),
            ("yuva444p12le", 12),
            ("gbrp12le", 12),
            ("rgb48be", 16),
            ("rgba64be", 16),
            ("gbrpf32le", 16),
        ] {
            assert_eq!(parse(&PHONE.replace("yuv420p", pixels)).unwrap().video.unwrap().depth, bits, "{pixels}");
        }
    }

    #[test]
    fn skips_cover_art_in_music() {
        let text = "  Duration: 00:03:05.00, start: 0.025057, bitrate: 320 kb/s
  Stream #0:0: Audio: mp3 (mp3float), 44100 Hz, stereo, fltp, 320 kb/s
  Stream #0:1: Video: mjpeg (Baseline), yuvj420p(pc), 500x500 [SAR 1:1 DAR 1:1], 90k tbr, 90k tbn (attached pic)";
        let info = parse(text).unwrap();
        assert!(info.video.is_none());
        assert_eq!(info.audio.unwrap().codec, "mp3");
    }

    #[test]
    fn a_title_that_looks_like_a_description_is_only_a_title() {
        // The second has digits of another script, which are no numbers to Rust.
        for title in ["Duration: 99:00:00.00", "Duration: ٣:٣٣:٣٣", "Stream #0:0: Video: vp9, 99999x99999, 9 fps"]
        {
            let named = PHONE.replace("  Duration", &format!("  Metadata:\n    title           : {title}\n  Duration"));
            assert_eq!(parse(&named), parse(PHONE), "{title}");
            let only = named.replace("  Duration: 00:00:12.53", "  Duration: N/A");
            assert_eq!(parse(&only).unwrap().duration, None, "{title}");
        }
    }

    #[test]
    fn nothing_playable_is_none() {
        let damaged = "some.txt: Invalid data found when processing input";
        assert!(parse(damaged).is_none());
        assert!(why_not(damaged).contains("damaged"));
        assert!(why_not("  Stream #0:0: Data: none").contains("no picture or sound"));
    }

    #[test]
    fn tiny_pictures() {
        let line = "Input #0, png_pipe, from 'fd:':
  Duration: N/A, bitrate: N/A
  Stream #0:0: Video: png, rgb24(pc, gbr/unknown/unknown), 8x1 [SAR 1:1 DAR 8:1], 25 fps, 25 tbr, 25 tbn";
        let v = parse(line).unwrap().video.unwrap();
        assert_eq!((v.width, v.height), (8, 1));
        assert!(is_picture(line) && !is_picture(PHONE));
    }

    #[test]
    fn the_length_is_where_the_last_packet_ends() {
        let list = "#software: Lavf\n#tb 0: 1/1000\n#tb 1: 1/48000\n#media_type 0: video\n\
            0, 0, 0, 40, 1112, 0x8a, F=0x0\n0, 40, 120, 40, 9, 0x8b\n1, 960, 960, 960, 7, 0xf1\n0, 80, 80, 40, 9, 0x8c\n";
        assert_eq!(last_end(list.as_bytes()), Some(0.16));
        let no_times = "#tb 0: 1/25\n0, 1, -9223372036854775808, 1, 9, 0x8b\n";
        assert_eq!(last_end(no_times.as_bytes()), None);
        assert_eq!(last_end("".as_bytes()), None);
    }

    #[test]
    fn rates() {
        assert_eq!(rate_from_fps(23.98), Rate { num: 24000, den: 1001 });
        assert_eq!(rate_from_fps(25.0), Rate { num: 25, den: 1 });
        assert_eq!(rate_from_fps(59.94), Rate { num: 60000, den: 1001 });
        assert_eq!(rate_from_fps(12.5), Rate { num: 12500, den: 1000 });
    }
}
