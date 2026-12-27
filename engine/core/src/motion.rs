//! How the camera moved from each frame of a video to the next, for steadying shaky
//! footage. Points that stand out are followed from one frame to the next, and the one
//! movement most of them agree on is the camera's: what goes its own way, like people
//! walking, is outvoted.
//!
//! - `picture`: a frame in gray, at several sizes, and points in it worth following
//! - `follow`: where a point went
//! - `agree`: the movement most points agree on

pub mod agree;
pub mod follow;
pub mod picture;

use crate::ffmpeg::{self, Running};
use crate::player::read_from;
use crate::time::Rate;
use picture::Picture;
use std::io::{self, Read};
use std::process::ChildStdout;

/// The longest side of the pictures looked at. Movement is found to a small part of a
/// pixel, so bigger ones are slower without being better.
const LONGEST: u32 = 640;
/// At least so many points, and such a share of those followed, must agree.
const AGREE_LEAST: usize = 10;
const AGREE_SHARE: f64 = 0.3;
/// How much two frames differ on average (of 255) when they are of different shots.
const CUT_LEAST: f32 = 16.0;

#[derive(Clone, Debug)]
pub struct MotionConfig {
    pub ffmpeg: String,
    pub path: String,
    /// The video's own size.
    pub width: u32,
    pub height: u32,
    pub rate: Rate,
    /// The frames to look at: `first` up to `end`, not included.
    pub first: i64,
    pub end: i64,
}

/// How what is in the picture moved since the frame before: turned and grown around the
/// picture's middle, and then shifted.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Step {
    /// Right and down, in picture heights.
    pub x: f64,
    pub y: f64,
    /// Clockwise, in radians.
    pub turn: f64,
    /// The natural logarithm of how much larger it got.
    pub grow: f64,
    /// Another shot starts here, so there is no movement.
    pub cut: bool,
}

/// Goes through a video from start to end; ask for a few frames at a time.
pub struct MotionFinder {
    cfg: MotionConfig,
    size: (usize, usize),
    decoding: Option<(Running, ChildStdout)>,
    last: Option<Picture>,
    /// The number of the frame that is read next.
    next: i64,
}

impl MotionFinder {
    pub fn new(cfg: MotionConfig) -> MotionFinder {
        let k = (LONGEST as f64 / cfg.width.max(cfg.height).max(1) as f64).min(1.0);
        let side = |v: u32| ((v as f64 * k).round() as usize).max(16);
        MotionFinder { size: (side(cfg.width), side(cfg.height)), decoding: None, last: None, next: cfg.first, cfg }
    }

    /// The steps to the next `count` frames, fewer at the end. The very first is no step.
    pub fn next_steps(&mut self, count: usize) -> io::Result<Vec<Step>> {
        let mut steps = Vec::new();
        while steps.len() < count && self.next < self.cfg.end {
            let Some(now) = self.read_picture()? else { break };
            steps.push(self.last.as_ref().map_or_else(Step::default, |last| step_between(last, &now)));
            self.last = Some(now);
            self.next += 1;
        }
        Ok(steps)
    }

    fn read_picture(&mut self) -> io::Result<Option<Picture>> {
        if self.decoding.is_none() {
            self.decoding = Some(self.decode(true)?);
        }
        let picture = self.read_whole();
        if picture.is_some() || self.next > self.cfg.first {
            return Ok(picture);
        }
        // Some computers offer hardware decoding that then gives no pictures at all.
        self.decoding = Some(self.decode(false)?);
        Ok(self.read_whole())
    }

    fn read_whole(&mut self) -> Option<Picture> {
        let (w, h) = self.size;
        let mut gray = vec![0u8; w * h];
        self.decoding.as_mut()?.1.read_exact(&mut gray).ok()?;
        Some(Picture::new(w, h, &gray))
    }

    fn decode(&self, hardware: bool) -> io::Result<(Running, ChildStdout)> {
        let (from, steady) = read_from(self.cfg.rate, self.cfg.first);
        let (w, h) = self.size;
        let mut cmd = ffmpeg::background_command(&self.cfg.ffmpeg);
        cmd.args(["-loglevel", "error"]);
        if hardware {
            cmd.args(["-hwaccel", "auto"]);
        }
        cmd.args(["-ss", &from]);
        ffmpeg::add_input(&mut cmd, &self.cfg.path);
        let filter = format!("{steady},scale={w}:{h}:flags=area,format=gray");
        let count = (self.cfg.end - self.cfg.first).max(0).to_string();
        cmd.args(["-frames:v", &count, "-map", "0:v:0", "-an", "-sn", "-vf", &filter]);
        cmd.args(["-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "gray", "pipe:1"]);
        let mut running = ffmpeg::spawn(cmd)?;
        let out = running.0.stdout.take().unwrap();
        Ok((running, out))
    }
}

/// The step from one picture to the next. Where nothing can be followed, like in the dark,
/// it is none.
pub fn step_between(last: &Picture, now: &Picture) -> Step {
    let went: Vec<_> = last.points().into_iter().filter_map(|p| Some((p, follow::follow(last, now, p)?))).collect();
    let (w, h) = last.size();
    let middle = ((w as f64 - 1.0) / 2.0, (h as f64 - 1.0) / 2.0);
    match agree::agreed(&went, middle) {
        Some((step, agree)) if agree >= AGREE_LEAST && agree as f64 >= went.len() as f64 * AGREE_SHARE => {
            let tall = h as f64;
            Step {
                x: step.x / tall,
                y: step.y / tall,
                turn: step.b.atan2(step.a),
                grow: step.a.hypot(step.b).ln(),
                cut: false,
            }
        }
        _ => Step { cut: last.differs(now) > CUT_LEAST, ..Step::default() },
    }
}
