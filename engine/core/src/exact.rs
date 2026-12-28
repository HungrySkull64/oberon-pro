//! One exact frame of a clip, for a resting playhead. FFmpeg has to decode from the
//! last keyframe up to it, which for a long gap between keyframes is slow. The
//! graphics card may be quicker at that or not, so the two are compared once a clip.

use crate::between::{Moves, Seen};
use crate::deep;
use crate::ffmpeg::{self, Output, Running};
use crate::player::{place_of, read_from, scale_filter, shape_of, Frame, PlayerConfig};
use std::collections::HashMap;
use std::io;
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{Arc, LazyLock, Mutex};
use std::thread;
use std::time::Duration;

/// Frames that are there sooner than this need no help from the graphics card.
const HEAD_START: Duration = Duration::from_millis(150);

#[derive(Clone, Copy, Debug, PartialEq)]
enum Way {
    Processor,
    GraphicsCard,
}

/// The quicker way for each clip that has been compared, by its path.
static QUICKER: LazyLock<Mutex<HashMap<String, Way>>> = LazyLock::new(Mutex::default);

/// Stops the decoding of a frame that is no longer wanted, from any thread.
#[derive(Clone, Default)]
pub struct Stop(Arc<Mutex<Work>>);

#[derive(Default)]
struct Work {
    stopped: bool,
    running: Vec<Running>,
}

impl Stop {
    pub fn stop(&self) {
        let mut work = self.0.lock().unwrap();
        work.stopped = true;
        work.running.clear();
    }

    /// Starts FFmpeg, unless this was stopped already.
    fn start(&self, cfg: &PlayerConfig, index: i64, way: Way) -> io::Result<Option<Output>> {
        let mut work = self.0.lock().unwrap();
        if work.stopped {
            return Ok(None);
        }
        let mut running = spawn(cfg, index, way)?;
        let out = running.take_output();
        work.running.push(running);
        Ok(out)
    }
}

/// Decodes exactly frame `index` (for scrubbing and frame stepping). Returns None
/// past the end of the clip, and when it was stopped.
pub fn exact_frame(cfg: &PlayerConfig, index: i64, stop: &Stop) -> io::Result<Option<Frame>> {
    let index = index.max(0);
    let known = QUICKER.lock().unwrap().get(&cfg.path).copied();
    let first = known.unwrap_or(Way::Processor);
    // Pictures, and frames wanted at their finest, stay with the processor.
    let compare = known.is_none() && !cfg.still && !cfg.fine;
    let data = match decode(cfg, index, stop, first, compare)? {
        // The graphics card can stop working, for example after sleep.
        None if first == Way::GraphicsCard => decode(cfg, index, stop, Way::Processor, false)?,
        data => data,
    };
    stop.stop(); // the slower one, if two were at it
    Ok(data.map(|data| Frame { time: cfg.rate.frame_seconds(index), index, data }))
}

/// The picture for any moment of the clip, drawn from the frames before and after it if it
/// is between two (between.rs). None as for `exact_frame`.
pub fn exact_moment(cfg: &PlayerConfig, time: f64, stop: &Stop) -> io::Result<Option<Frame>> {
    let (index, on) = place_of(time.max(0.0), cfg.rate.fps(), 1.0);
    if on == 0.0 {
        return exact_frame(cfg, index, stop);
    }
    let raw = PlayerConfig { raw: true, ..cfg.clone() };
    let one = |index| decode(&raw, index, stop, Way::Processor, false);
    let (from, to) = thread::scope(|s| {
        let to = s.spawn(|| one(index + 1));
        (one(index), to.join())
    });
    let Some(from) = from? else { return Ok(None) };
    // Past the clip's end there is no next one: the last stays.
    let to = to.map_err(|_| io::Error::other("a frame could not be read"))??;
    let mut data = from.clone();
    if let Some(to) = to {
        let shape = shape_of(cfg);
        if let Some(moves) = Moves::between(&Seen::new(shape, &from), &Seen::new(shape, &to)) {
            moves.draw(shape, &from, &to, on, &mut data);
        }
    }
    cfg.finish(&mut data);
    Ok(Some(Frame { time, index, data }))
}

/// Decodes the frame one way and, to `compare`, after a head start the other way too.
/// Whichever is there first is used, and remembered.
fn decode(cfg: &PlayerConfig, index: i64, stop: &Stop, way: Way, compare: bool) -> io::Result<Option<Vec<u8>>> {
    let (done, results) = channel();
    start(cfg, stop.start(cfg, index, way)?, way, &done);
    if compare {
        match results.recv_timeout(HEAD_START) {
            Err(RecvTimeoutError::Timeout) => {
                start(cfg, stop.start(cfg, index, Way::GraphicsCard)?, Way::GraphicsCard, &done);
            }
            quick => return Ok(quick.ok().map(|(_, data)| data)),
        }
    }
    drop(done);
    // Ends without a result when neither way gave a whole picture.
    let Ok((quicker, data)) = results.recv() else { return Ok(None) };
    if compare {
        QUICKER.lock().unwrap().insert(cfg.path.clone(), quicker);
    }
    Ok(Some(data))
}

/// Reads the picture on a thread of its own and sends it on if it is whole.
fn start(cfg: &PlayerConfig, out: Option<Output>, way: Way, done: &Sender<(Way, Vec<u8>)>) {
    let Some(mut out) = out else { return };
    let (cfg, done) = (cfg.clone(), done.clone());
    thread::spawn(move || {
        let mut data = vec![0; cfg.frame_bytes()];
        if cfg.read_frame(&mut out, &mut data).is_ok() {
            let _ = done.send((way, data));
        }
    });
}

fn spawn(cfg: &PlayerConfig, index: i64, way: Way) -> io::Result<Running> {
    let mut cmd = ffmpeg::command(&cfg.ffmpeg);
    cmd.args(["-loglevel", "error"]);
    if way == Way::GraphicsCard {
        cmd.args(["-hwaccel", "auto"]);
    }
    let mut filter = scale_filter(cfg);
    if !cfg.still {
        let (from, steady) = read_from(cfg.rate, index);
        cmd.args(["-ss", &from]);
        filter = format!("{steady},{filter}");
    }
    ffmpeg::add_input(&mut cmd, &cfg.path);
    cmd.args(["-map", "0:v:0", "-an", "-sn", "-frames:v", "1", "-vf", &filter]).args([
        "-f",
        "rawvideo",
        "-pix_fmt",
        deep::pixel_format(cfg.deep),
        "pipe:1",
    ]);
    ffmpeg::spawn(cmd)
}
