//! Pictures from last to first. Video only decodes forwards, so it is read in short
//! stretches, the last one first, and each is handed over the other way round. The
//! stretch before it starts decoding meanwhile, so that there is no wait in between.

use super::{broke_off, frames_ahead, restart, video_command};
use super::{Frame, PlayerConfig, RanOut, SharedProcess, VideoStream};
use crate::ffmpeg::{self, Output};
use std::io;
use std::sync::mpsc::{channel, sync_channel, Receiver};
use std::sync::{Arc, Mutex};
use std::thread;

/// Frames in a stretch. Every stretch means decoding from the keyframe before it, so
/// long ones are quicker, but all of it is in memory at once.
const STRETCH: usize = 48;
/// In the first one, for a quick start.
const STRETCH_FIRST: i64 = 16;
const STRETCH_LEAST: usize = 6;
const STRETCH_BYTES: usize = 128 << 20;

/// Frames `from` up to (not with) `to`.
#[derive(Clone, Copy)]
struct Stretch {
    from: i64,
    to: i64,
}

impl Stretch {
    fn ending_at(to: i64, most: i64) -> Option<Stretch> {
        (to > 0).then(|| Stretch { from: (to - most).max(0), to })
    }

    fn len(self) -> usize {
        (self.to - self.from) as usize
    }

    fn command(self, cfg: &PlayerConfig, hardware: bool) -> ffmpeg::Reader {
        video_command(cfg, self.from, Some(self.to - self.from), hardware)
    }
}

/// Decodes from frame `first` back to the clip's start.
pub(super) fn start(cfg: &PlayerConfig, first: i64) -> io::Result<VideoStream> {
    let size = cfg.frame_bytes();
    let most = (STRETCH_BYTES / size).clamp(STRETCH_LEAST, STRETCH) as i64;
    let newest = Stretch { from: (first + 1 - most.min(STRETCH_FIRST)).max(0), to: first + 1 };
    let mut running = ffmpeg::spawn(newest.command(cfg, true))?;
    let out = running.take_output().unwrap();
    let proc: SharedProcess = Arc::new(Mutex::new(Some(running)));
    let (tx, frames) = sync_channel(frames_ahead(size));
    let (spare, spares) = channel::<Vec<u8>>();
    let ran_out = RanOut::new();
    let mut reader =
        Reader { cfg: cfg.clone(), proc: proc.clone(), spares, size, hardware: true, ran_out: ran_out.clone() };
    thread::Builder::new().name("oberon-back".into()).spawn(move || {
        let mut now = Some((newest, out));
        while let Some((stretch, out)) = now {
            let Some(mut pictures) = reader.read(stretch, out) else { return };
            if stretch.to == first + 1 && !pictures.is_empty() {
                // A clip's length is often rounded up: its last picture holds until there.
                let last = pictures.last().cloned().unwrap();
                pictures.resize(stretch.len(), last);
            }
            // Decoding on while these are handed over.
            now = Stretch::ending_at(stretch.from, most).and_then(|s| Some((s, reader.open(s)?)));
            for (n, data) in pictures.into_iter().enumerate().rev() {
                let index = stretch.from + n as i64;
                if tx.send(Frame { time: reader.cfg.rate.frame_seconds(index), index, data }).is_err() {
                    return;
                }
            }
        }
    })?;
    Ok(VideoStream {
        proc,
        frames,
        spare,
        next: None,
        due: None,
        last: first + 1,
        back: true,
        ended: false,
        out: ran_out,
        moments: None,
    })
}

struct Reader {
    cfg: PlayerConfig,
    proc: SharedProcess,
    spares: Receiver<Vec<u8>>,
    size: usize,
    hardware: bool,
    ran_out: RanOut,
}

impl Reader {
    fn open(&self, stretch: Stretch) -> Option<Output> {
        restart(&self.proc, stretch.command(&self.cfg, self.hardware))
    }

    /// The stretch's pictures, first to last; fewer when the clip ends first. None once stopped.
    fn read(&mut self, stretch: Stretch, out: Output) -> Option<Vec<Vec<u8>>> {
        let mut pictures = self.read_all(stretch, out);
        if pictures.len() < stretch.len() && (broke_off(&self.proc) || (pictures.is_empty() && self.hardware)) {
            // Some computers offer hardware decoding that then gives no pictures at all.
            self.hardware &= !pictures.is_empty();
            let again = self.open(stretch)?;
            pictures = self.read_all(stretch, again);
        }
        if pictures.len() < stretch.len() {
            self.ran_out.at(stretch.from + pictures.len() as i64);
        }
        Some(pictures)
    }

    fn read_all(&self, stretch: Stretch, mut out: Output) -> Vec<Vec<u8>> {
        let mut pictures = Vec::new();
        for _ in stretch.from..stretch.to {
            let mut data = self.spares.try_recv().unwrap_or_else(|_| vec![0u8; self.size]);
            if self.cfg.read_frame(&mut out, &mut data).is_err() {
                break;
            }
            pictures.push(data);
        }
        pictures
    }
}
