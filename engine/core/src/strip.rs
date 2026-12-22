//! Small pictures of a stretch of a clip, as JPEGs kept in memory. Getting one
//! exact frame means starting FFmpeg and decoding from the last keyframe, far too
//! slow to follow a moving playhead; these are ready before they're needed.

use crate::ffmpeg;
use crate::time::Rate;
use std::io::{self, Read};

/// The longest side of a picture. Soft next to the exact frame, but clear in motion.
const LONGEST: u32 = 640;

#[derive(Clone, Debug)]
pub struct StripConfig {
    pub ffmpeg: String,
    pub path: String,
    /// Pictures per second of the clip.
    pub rate: Rate,
    /// The first picture, counted at `rate` from the clip's start.
    pub first: i64,
    pub count: u32,
    /// Show the keyframe before each picture's time instead: quick to get from
    /// anywhere in a long clip. For a single picture.
    pub rough: bool,
}

/// The pictures asked for, in order. Fewer than `count` when the clip ends first.
pub fn strip(cfg: &StripConfig) -> io::Result<Vec<Vec<u8>>> {
    if !cfg.rough {
        let pictures = decode(cfg, true)?;
        if !pictures.is_empty() {
            return Ok(pictures);
        }
    }
    // Some computers offer hardware decoding that then gives no pictures at all.
    decode(cfg, false)
}

fn decode(cfg: &StripConfig, hardware: bool) -> io::Result<Vec<Vec<u8>>> {
    let mut cmd = ffmpeg::background_command(&cfg.ffmpeg);
    cmd.args(["-loglevel", "error"]);
    if hardware {
        cmd.args(["-hwaccel", "auto"]);
    }
    if cfg.rough {
        cmd.args(["-skip_frame", "nokey", "-noaccurate_seek"]);
    }
    // By way of RGB, as the exact frames are, so the colours match theirs.
    let filter = format!(
        "scale={LONGEST}:{LONGEST}:force_original_aspect_ratio=decrease:flags=bilinear,format=rgb24,\
         scale=out_color_matrix=bt601:out_range=pc,format=yuvj420p"
    );
    cmd.args(["-ss", &ffmpeg::seconds_arg(cfg.rate.frame_seconds(cfg.first))])
        .arg("-i")
        .arg(&cfg.path)
        .args(["-map", "0:v:0", "-an", "-sn", "-vf", &filter])
        .args(["-frames:v", &cfg.count.to_string()])
        .args(["-c:v", "mjpeg", "-q:v", "4", "-f", "image2pipe"]);
    if cfg.rough {
        // The keyframe is from before the start, where a steady rate would drop it.
        cmd.args(["-fps_mode", "passthrough"]);
    } else {
        cmd.args(["-r", &format!("{}/{}", cfg.rate.num, cfg.rate.den)]);
    }
    cmd.arg("pipe:1");
    let mut running = ffmpeg::spawn(cmd)?;
    let mut data = Vec::new();
    running.0.stdout.take().unwrap().read_to_end(&mut data)?;
    Ok(split_jpegs(&data))
}

/// Cuts JPEGs written one after another apart: one's end mark right before the
/// next one's start mark, which can't occur inside a picture.
fn split_jpegs(data: &[u8]) -> Vec<Vec<u8>> {
    let mut out = Vec::new();
    let mut from = 0;
    for at in 2..data.len().saturating_sub(1) {
        if data[at - 2..at + 2] == [0xff, 0xd9, 0xff, 0xd8] {
            out.push(data[from..at].to_vec());
            from = at;
        }
    }
    // The last one counts only if it is whole.
    if data[from..].ends_with(&[0xff, 0xd9]) {
        out.push(data[from..].to_vec());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::split_jpegs;

    #[test]
    fn splits_pictures_and_drops_a_cut_off_one() {
        let a = [0xff, 0xd8, 1, 0xff, 0x00, 2, 0xff, 0xd9];
        let b = [0xff, 0xd8, 3, 0xff, 0xd9];
        let both = [&a[..], &b[..]].concat();
        assert_eq!(split_jpegs(&both), [a.to_vec(), b.to_vec()]);
        assert_eq!(split_jpegs(&both[..both.len() - 1]), [a.to_vec()]);
        assert!(split_jpegs(&[]).is_empty());
    }
}
