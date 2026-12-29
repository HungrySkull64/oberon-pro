//! A clip's sound, decoded ahead on a thread of its own.

use super::{broke_off, restart, PlayerConfig, SharedProcess, AUDIO_CHANNELS, AUDIO_RATE};
use crate::ffmpeg::{self, Output};
use std::io::{self, Read};
use std::sync::mpsc::{sync_channel, Receiver, SyncSender};
use std::sync::{Arc, Mutex};
use std::thread;

/// Sound decoded ahead, in chunks of 1024 sample frames (about 2.7 s).
const AUDIO_AHEAD: usize = 128;
pub(super) const AUDIO_CHUNK: usize = 1024 * AUDIO_CHANNELS;
const FRAME_BYTES: usize = 4 * AUDIO_CHANNELS;

pub(super) struct AudioStream {
    /// The FFmpeg decoding it. Its reading thread may start another; None once stopped.
    proc: SharedProcess,
    pub chunks: Receiver<Vec<f32>>,
    pub ended: bool,
}

impl Drop for AudioStream {
    fn drop(&mut self) {
        self.proc.lock().unwrap().take();
    }
}

fn command(cfg: &PlayerConfig, time: f64) -> ffmpeg::Reader {
    let mut cmd = ffmpeg::command(&cfg.ffmpeg);
    cmd.args(["-loglevel", "error", "-ss", &ffmpeg::seconds_arg(time)]);
    ffmpeg::add_input(&mut cmd, &cfg.path);
    cmd.args(["-map", "0:a:0", "-vn", "-sn", "-ac", "2", "-ar", &AUDIO_RATE.to_string(), "-f", "f32le", "pipe:1"]);
    cmd
}

/// Decodes from `time` seconds on.
pub(super) fn start(cfg: &PlayerConfig, time: f64) -> io::Result<AudioStream> {
    let mut running = ffmpeg::spawn(command(cfg, time))?;
    let mut out = running.take_output().unwrap();
    let proc: SharedProcess = Arc::new(Mutex::new(Some(running)));
    let (tx, chunks) = sync_channel(AUDIO_AHEAD);
    let (cfg, shared) = (cfg.clone(), proc.clone());
    thread::Builder::new().name("oberon-audio".into()).spawn(move || {
        let mut done = 0; // sample frames
        while let Some(more) = read_all(&mut out, &tx).filter(|more| *more > 0) {
            done += more;
            if !broke_off(&shared) {
                return;
            }
            // FFmpeg stopped halfway: another goes on from there.
            let from = time + done as f64 / AUDIO_RATE as f64;
            let Some(again) = restart(&shared, command(&cfg, from)) else { return };
            out = again;
        }
    })?;
    Ok(AudioStream { proc, chunks, ended: false })
}

/// Hands on what FFmpeg gives until it stops: how many sample frames. None if nobody listens.
fn read_all(out: &mut Output, to: &SyncSender<Vec<f32>>) -> Option<usize> {
    let mut bytes = vec![0u8; AUDIO_CHUNK * 4];
    let mut done = 0;
    loop {
        // A whole chunk, or what's left at the end.
        let mut filled = 0;
        while filled < bytes.len() {
            match out.read(&mut bytes[filled..]) {
                Ok(0) | Err(_) => break,
                Ok(n) => filled += n,
            }
        }
        let usable = filled - filled % FRAME_BYTES;
        if usable > 0 {
            let chunk = bytes[..usable].as_chunks::<4>().0.iter().map(|b| f32::from_le_bytes(*b)).collect();
            to.send(chunk).ok()?;
            done += usable / FRAME_BYTES;
        }
        if usable < bytes.len() {
            return Some(done);
        }
    }
}
