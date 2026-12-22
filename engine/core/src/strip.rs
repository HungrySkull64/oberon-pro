//! Quick pictures of a stretch of a clip, as JPEGs kept in memory. Getting one
//! exact frame means starting FFmpeg and decoding from the last keyframe, far too
//! slow to follow a moving playhead; these are ready before they're needed.

use crate::ffmpeg;
use crate::time::Rate;
use std::io::{self, Read};
use std::process::Command;
use std::thread;

#[derive(Clone, Debug)]
pub struct StripConfig {
    pub ffmpeg: String,
    pub path: String,
    /// The pictures' longest side.
    pub longest: u32,
    /// Pictures per second of the clip.
    pub rate: Rate,
}

/// `count` pictures from the `first` on, counted at the rate from the clip's
/// start. Fewer when the clip ends first.
pub fn strip(cfg: &StripConfig, first: i64, count: u32) -> io::Result<Vec<Vec<u8>>> {
    let run = |hardware: bool| {
        let mut cmd = ffmpeg::background_command(&cfg.ffmpeg);
        if hardware {
            cmd.args(["-hwaccel", "auto"]);
        }
        add_source(&mut cmd, cfg, first, "");
        cmd.args(["-r", &format!("{}/{}", cfg.rate.num, cfg.rate.den), "-frames:v", &count.to_string()]);
        read_jpegs(cmd)
    };
    let pictures = run(true)?;
    if !pictures.is_empty() {
        return Ok(pictures);
    }
    // Some computers offer hardware decoding that then gives no pictures at all.
    run(false)
}

/// `run` pictures in a row from each number in `at` on; the runs are made at the
/// same time. Each picture shows the keyframe before its time, which is quick to
/// get from anywhere in a long clip; empty when there is none.
pub fn overview(cfg: &StripConfig, at: &[i64], run: u32) -> io::Result<Vec<Vec<u8>>> {
    let run = run.max(1);
    let one = |n: i64| if run == 1 { keyframe(cfg, n) } else { keyframes(cfg, n, run) };
    let runs: io::Result<Vec<_>> = thread::scope(|s| {
        let running: Vec<_> = at.iter().map(|&n| s.spawn(move || one(n))).collect();
        running.into_iter().map(|r| r.join().expect("no panics in here")).collect()
    });
    Ok(runs?.into_iter().flatten().collect())
}

/// One picture, by going straight to it.
fn keyframe(cfg: &StripConfig, n: i64) -> io::Result<Vec<Vec<u8>>> {
    let mut cmd = keyframes_only(cfg);
    add_source(&mut cmd, cfg, n, "");
    // The keyframe is from before the start, where a steady rate would drop it.
    cmd.args(["-fps_mode", "passthrough", "-frames:v", "1"]);
    Ok(vec![read_jpegs(cmd)?.pop().unwrap_or_default()])
}

/// Exactly `run` pictures, by reading all of that stretch of the file once. Opening a
/// long file takes most of the time a single picture needs, so this is far quicker
/// for each, unless the file is nearly all keyframes.
fn keyframes(cfg: &StripConfig, first: i64, run: u32) -> io::Result<Vec<Vec<u8>>> {
    let mut cmd = keyframes_only(cfg);
    // Where the file allows it, what lies between the keyframes isn't even read.
    cmd.args(["-discard:v", "nokey"]);
    // Holds each keyframe until the next one's time.
    let steady = format!(",fps=fps={}/{}:start_time=0:round=up", cfg.rate.num, cfg.rate.den);
    add_source(&mut cmd, cfg, first, &steady);
    cmd.args(["-frames:v", &run.to_string()]);
    let mut pictures = read_jpegs(cmd)?;
    if pictures.is_empty() {
        // No other keyframe up to the clip's end: all of it shows the one before.
        pictures = keyframe(cfg, first)?;
    }
    // After the last keyframe there is nothing new to see.
    let last = pictures.last().cloned().unwrap_or_default();
    pictures.resize(run as usize, last);
    Ok(pictures)
}

fn keyframes_only(cfg: &StripConfig) -> Command {
    let mut cmd = ffmpeg::background_command(&cfg.ffmpeg);
    cmd.args(["-threads", "1", "-skip_frame", "nokey", "-noaccurate_seek"]);
    cmd
}

/// The clip from picture `first` on, made small. `then`: more filters, each after a comma.
fn add_source(cmd: &mut Command, cfg: &StripConfig, first: i64, then: &str) {
    let longest = cfg.longest;
    // By way of RGB, as the exact frames are, so the colours match theirs.
    let filter = format!(
        "scale={longest}:{longest}:force_original_aspect_ratio=decrease:flags=bilinear,format=rgb24,\
         scale=out_color_matrix=bt601:out_range=pc,format=yuvj420p{then}"
    );
    cmd.args(["-loglevel", "error", "-ss", &ffmpeg::seconds_arg(cfg.rate.frame_seconds(first))])
        .arg("-i")
        .arg(&cfg.path)
        .args(["-map", "0:v:0", "-an", "-sn", "-vf", &filter]);
}

fn read_jpegs(mut cmd: Command) -> io::Result<Vec<Vec<u8>>> {
    cmd.args(["-c:v", "mjpeg", "-q:v", "4", "-f", "image2pipe", "pipe:1"]);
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
