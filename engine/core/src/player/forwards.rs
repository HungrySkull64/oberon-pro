//! Pictures one after another, decoded ahead on a thread of their own.

use super::{broke_off, frames_ahead, restart, video_command};
use super::{Frame, PlayerConfig, RanOut, SharedProcess, VideoStream};
use crate::ffmpeg::{self, Output};
use std::io;
use std::sync::mpsc::{channel, sync_channel, Receiver, SyncSender};
use std::sync::{Arc, Mutex};
use std::thread;

/// Decodes from frame `first` on.
pub(super) fn start(cfg: &PlayerConfig, first: i64) -> io::Result<VideoStream> {
    let mut running = ffmpeg::spawn(video_command(cfg, first, None, true))?;
    let out = running.take_output().unwrap();
    let proc: SharedProcess = Arc::new(Mutex::new(Some(running)));
    let (tx, frames) = sync_channel(frames_ahead(cfg.frame_bytes()));
    let (spare, spares) = channel();
    let ran_out = RanOut::new();
    let hardware = !cfg.still;
    let reader = Reader { cfg: cfg.clone(), proc: proc.clone(), spares, hardware, ran_out: ran_out.clone() };
    thread::Builder::new().name("oberon-video".into()).spawn(move || reader.run(first, out, &tx))?;
    Ok(VideoStream {
        proc,
        frames,
        spare,
        next: None,
        due: None,
        last: first - 1,
        back: false,
        ended: false,
        out: ran_out,
        moments: None,
    })
}

struct Reader {
    cfg: PlayerConfig,
    proc: SharedProcess,
    spares: Receiver<Vec<u8>>,
    hardware: bool,
    ran_out: RanOut,
}

impl Reader {
    fn run(mut self, first: i64, mut out: Output, to: &SyncSender<Frame>) {
        let size = self.cfg.frame_bytes();
        // The next picture, and the first one of the FFmpeg reading now.
        let (mut index, mut began) = (first, first);
        loop {
            let mut data = self.spares.try_recv().unwrap_or_else(|_| vec![0u8; size]);
            if self.cfg.read_frame(&mut out, &mut data).is_ok() {
                if to.send(Frame { time: self.cfg.rate.frame_seconds(index), index, data }).is_err() {
                    return;
                }
                index += 1;
                continue;
            }
            let Some(again) = self.go_on(index, index > began) else { break };
            out = again;
            began = index;
        }
        self.ran_out.at(index);
    }

    /// There is nothing more to read: another FFmpeg to go on from picture `index`, if that can help.
    fn go_on(&mut self, index: i64, gave_some: bool) -> Option<Output> {
        if gave_some {
            // Its end, unless FFmpeg stopped halfway.
            broke_off(&self.proc).then_some(())?;
        } else {
            // Some computers offer hardware decoding that then gives no pictures at all: once
            // more without it.
            self.hardware.then_some(())?;
            self.hardware = false;
        }
        restart(&self.proc, video_command(&self.cfg, index, None, self.hardware))
    }
}
