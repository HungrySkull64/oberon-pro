//! Tries the graphics card before an export trusts it. Having a card says little:
//! its driver may be too old, the size too big for it, or the pictures may come
//! out wrong. So it makes a very short video with the export's own settings,
//! which is then read back and compared.

use crate::deep;
use crate::encoders::Encoder;
use crate::exact::{exact_frame, Stop};
use crate::export::{ExportConfig, Exporter, Format};
use crate::player::PlayerConfig;
use crate::probe::probe;
use std::io;
use std::sync::mpsc::channel;
use std::thread;
use std::time::Duration;

const FRAMES: usize = 8;
/// A driver that takes longer than this for a few frames is stuck.
const LIMIT: Duration = Duration::from_secs(12);

/// The first graphics card that makes a good video with these settings, or the
/// processor. `scratch` is a file it may write and delete.
pub fn pick_encoder(cfg: &ExportConfig, scratch: &str) -> Encoder {
    if !matches!(cfg.format, Format::H264 | Format::Hevc) {
        return Encoder::Processor;
    }
    let works = |card: &Encoder| {
        let good = try_encoder(&ExportConfig { encoder: *card, output: scratch.into(), audio: None, ..cfg.clone() });
        let _ = std::fs::remove_file(scratch);
        good.unwrap_or(false)
    };
    Encoder::cards().iter().copied().find(works).unwrap_or(Encoder::Processor)
}

/// A flat colour for each half of the picture, brighter with every frame.
fn colours(n: usize) -> [[u8; 4]; 2] {
    let step = n as u8 * 12;
    [[90 + step, 60, 40, 255], [30, 80 + step, 150, 255]]
}

fn try_encoder(cfg: &ExportConfig) -> io::Result<bool> {
    let mut e = Exporter::start(cfg)?;
    let stopper = e.stopper();
    let (done, finished) = channel();
    let half = cfg.width as usize / 2;
    let (width, height, deep) = (cfg.width as usize, cfg.height as usize, cfg.deep);
    thread::Builder::new().name("oberon-trial".into()).spawn(move || {
        let mut make = || {
            for n in 0..FRAMES {
                let pixel = |c: [u8; 4]| if deep { deep::window_pixel(c).to_vec() } else { c.to_vec() };
                let [left, right] = colours(n).map(pixel);
                let row = [left.repeat(half), right.repeat(width - half)].concat();
                e.write(&row.repeat(height))?;
            }
            e.finish()
        };
        let _ = done.send(make());
    })?;
    match finished.recv_timeout(LIMIT) {
        Ok(result) => result?,
        Err(_) => {
            stopper.stop();
            return Ok(false);
        }
    }
    reads_back(cfg)
}

/// Whether the trial's frames are all there, in order, in the right colours and as deep as asked.
fn reads_back(cfg: &ExportConfig) -> io::Result<bool> {
    let file = PlayerConfig {
        ffmpeg: cfg.ffmpeg.clone(),
        path: cfg.output.clone(),
        width: cfg.width,
        height: cfg.height,
        rate: cfg.rate,
        has_video: true,
        has_audio: false,
        still: false,
        fine: false,
        deep: false,
        full_range: false,
        raw: false,
    };
    if cfg.deep && !probe(&cfg.ffmpeg, &cfg.output).is_ok_and(|m| m.video.is_some_and(|v| v.depth > 8)) {
        return Ok(false);
    }
    let (width, height) = (cfg.width as usize, cfg.height as usize);
    for n in [0, FRAMES - 1] {
        let Some(f) = exact_frame(&file, n as i64, &Stop::default())? else { return Ok(false) };
        for (side, want) in colours(n).iter().enumerate() {
            let at = (height / 2 * width + width / 4 + side * width / 2) * 4;
            if (0..3).any(|i| f.data[at + i].abs_diff(want[i]) > 14) {
                return Ok(false);
            }
        }
    }
    Ok(true)
}
