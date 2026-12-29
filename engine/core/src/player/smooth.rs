//! Slow motion that is smooth: pictures for any moment, also between two frames, where they
//! are drawn from both (between.rs). One thread finds how things move while another draws.

use super::{backwards, forwards, frames_ahead, Frame, PlayerConfig, VideoStream};
use crate::between::{Moves, Seen, Shape};
use std::io;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::mpsc::{channel, sync_channel, Receiver, Sender, SyncSender};
use std::sync::Arc;
use std::thread;

/// A moment this close to a frame, as a part of the time to the next, is that frame.
const NEAR: f64 = 0.02;
/// Times are asked for with a little added, and rounded.
const ROUNDING: f64 = 1e-5; // seconds
/// While playing, a picture for a moment this near takes too long to be there in time.
const SOON: i64 = 2;
/// Pairs of frames whose movement is found before it is needed.
const PAIRS_AHEAD: usize = 2;

/// The times to draw pictures for, in the order they are shown.
pub(super) struct Moments {
    times: Arc<Vec<f64>>,
    way: f64,
    late: Arc<Late>,
}

/// Which pictures come too late to be worth drawing.
struct Late {
    /// The number of the moment that was asked for last.
    shown: AtomicI64,
    /// Whoever asks waits for every picture, so none is too late.
    waits: AtomicBool,
}

impl Late {
    fn is_late(&self, number: i64) -> bool {
        let shown = self.shown.load(Ordering::Relaxed);
        shown > 0 && number < shown + SOON && !self.waits.load(Ordering::Relaxed)
    }
}

impl Moments {
    /// The number of the moment that shows at `time`.
    pub(super) fn number_at(&self, time: f64) -> i64 {
        let gone = self.times.partition_point(|t| t * self.way <= time * self.way + ROUNDING);
        gone.max(1) as i64 - 1
    }

    /// While playing, pictures that come too late needn't be drawn any more.
    pub(super) fn shown(&self, number: i64) {
        self.late.shown.store(number, Ordering::Relaxed);
    }

    pub(super) fn waited_for(&self) {
        self.late.waits.store(true, Ordering::Relaxed);
    }
}

pub(crate) fn shape_of(cfg: &PlayerConfig) -> Shape {
    Shape { width: cfg.width as usize, height: cfg.height as usize, deep: cfg.deep, fine: cfg.fine }
}

/// The frame of the clip shown at a moment, or the one it is on its way from, counted the way
/// it plays (below 0 when backwards), and how far it is to the next.
pub(crate) fn place_of(time: f64, fps: f64, way: f64) -> (i64, f32) {
    let place = time * fps * way;
    let frame = (place + NEAR).floor();
    let on = place - frame;
    (frame as i64, if on < NEAR { 0.0 } else { on as f32 })
}

/// A frame of the clip, shared by what is drawn from it.
type Pixels = Arc<Vec<u8>>;

/// What to draw between two frames.
struct Pair {
    from: Pixels,
    /// The next frame, and how things move until there. None: the first one stays.
    to: Option<(Pixels, Moves)>,
    /// The numbers of the moments, and how far on the way each is.
    moments: Vec<(i64, f32)>,
}

pub(super) fn start(cfg: &PlayerConfig, times: Vec<f64>) -> io::Result<VideoStream> {
    let way = if times[times.len() - 1] < times[0] { -1.0 } else { 1.0 };
    let raw = PlayerConfig { raw: true, has_audio: false, ..cfg.clone() };
    let (first, _) = place_of(times[0], cfg.rate.fps(), way);
    let source =
        if way < 0.0 { backwards::start(&raw, (-first).max(0))? } else { forwards::start(&raw, first.max(0))? };
    let times = Arc::new(times);
    let late = Arc::new(Late { shown: AtomicI64::new(0), waits: AtomicBool::new(false) });
    let (pairs_out, pairs) = sync_channel(PAIRS_AHEAD);
    let (out, frames) = sync_channel(frames_ahead(cfg.frame_bytes()));
    let (spare, spares) = channel::<Vec<u8>>();
    let (proc, ran_out) = (source.proc.clone(), source.out.clone());
    // Stopping FFmpeg ends the first thread, which ends the second.
    let used = source.spare.clone();
    let source = Source { stream: source, way: way as i64, last: None };
    let plan = plan(&times, cfg.rate.fps(), way);
    let finder = Finder { shape: shape_of(cfg), source, late: late.clone() };
    thread::Builder::new().name("oberon-moves".into()).spawn(move || finder.run(plan, &pairs_out))?;
    let drawer = Drawer { cfg: cfg.clone(), times: times.clone(), out, spares, used, late: late.clone() };
    thread::Builder::new().name("oberon-between".into()).spawn(move || drawer.run(&pairs))?;
    let moments = Some(Moments { times, way, late });
    Ok(VideoStream {
        proc,
        frames,
        spare,
        next: None,
        due: None,
        last: -1,
        back: false,
        ended: false,
        out: ran_out,
        moments,
    })
}

/// The moments that lie between the same two frames together, with the first frame's number.
fn plan(times: &[f64], fps: f64, way: f64) -> Vec<(i64, Vec<(i64, f32)>)> {
    let mut plan: Vec<(i64, Vec<(i64, f32)>)> = Vec::new();
    for (n, time) in times.iter().enumerate() {
        let (frame, on) = place_of(*time, fps, way);
        match plan.last_mut() {
            Some((last, moments)) if *last == frame => moments.push((n as i64, on)),
            _ => plan.push((frame, vec![(n as i64, on)])),
        }
    }
    plan
}

/// The clip's own frames, one after another.
struct Source {
    stream: VideoStream,
    way: i64,
    last: Option<(i64, Pixels)>,
}

impl Source {
    /// The frame with this number, counted the way it plays. None once there are no more.
    fn get(&mut self, number: i64) -> Option<Pixels> {
        loop {
            if let Some((n, pixels)) = &self.last {
                if *n >= number {
                    return Some(pixels.clone());
                }
            }
            let frame = self.stream.frames.recv().ok()?;
            let last = self.last.replace((frame.index * self.way, Arc::new(frame.data)));
            give_back(last.map(|(_, pixels)| pixels), &self.stream.spare);
        }
    }
}

/// Lets the memory of a frame nobody needs any more be used again.
fn give_back(pixels: Option<Pixels>, spare: &Sender<Vec<u8>>) {
    if let Some(data) = pixels.and_then(Arc::into_inner) {
        let _ = spare.send(data);
    }
}

struct Finder {
    shape: Shape,
    source: Source,
    late: Arc<Late>,
}

impl Finder {
    fn run(mut self, plan: Vec<(i64, Vec<(i64, f32)>)>, out: &SyncSender<Pair>) {
        // The frame looked at last is often the first of the next two.
        let mut seen: Option<(i64, Seen)> = None;
        let mut held: Option<Pixels> = None;
        for (number, moments) in plan {
            let Some(from) = self.source.get(number).or_else(|| held.take()) else { return };
            held = Some(from.clone());
            let is_needed = moments.iter().any(|&(n, on)| on > 0.0 && !self.late.is_late(n));
            let next = is_needed.then(|| self.source.get(number + 1)).flatten();
            let to = next.and_then(|to| {
                let first = match seen.take() {
                    Some((n, first)) if n == number => first,
                    _ => Seen::new(self.shape, &from),
                };
                let second = Seen::new(self.shape, &to);
                let moves = Moves::between(&first, &second);
                seen = Some((number + 1, second));
                Some((to, moves?))
            });
            if out.send(Pair { from, to, moments }).is_err() {
                return;
            }
        }
    }
}

struct Drawer {
    cfg: PlayerConfig,
    times: Arc<Vec<f64>>,
    out: SyncSender<Frame>,
    spares: Receiver<Vec<u8>>,
    used: Sender<Vec<u8>>,
    late: Arc<Late>,
}

impl Drawer {
    fn run(self, pairs: &Receiver<Pair>) {
        let shape = shape_of(&self.cfg);
        for Pair { from, to, moments } in pairs {
            for (n, &(index, on)) in moments.iter().enumerate() {
                let is_last = n + 1 == moments.len();
                if on > 0.0 && !is_last && self.late.is_late(index) {
                    continue; // too late to be seen
                }
                let mut data = self.spares.try_recv().unwrap_or_else(|_| vec![0u8; from.len()]);
                match &to {
                    Some((to, moves)) if on > 0.0 => moves.draw(shape, &from, to, on, &mut data),
                    _ => data.copy_from_slice(&from),
                }
                self.cfg.finish(&mut data);
                if self.out.send(Frame { time: self.times[index as usize], index, data }).is_err() {
                    return;
                }
            }
            give_back(Some(from), &self.used);
            give_back(to.map(|(to, _)| to), &self.used);
        }
    }
}
