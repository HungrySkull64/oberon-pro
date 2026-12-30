//! Waveforms: how loud a clip's sound is over time, for drawing on the timeline.

use crate::ffmpeg;
use std::io::Read;

/// Sound is read at this rate for waveforms: plenty for a picture of loudness.
const RATE: u32 = 8_000;

/// The loudest point (0..1) in each 1/`per_second` slice of the file's first
/// sound track, mixed to mono.
pub fn peaks(ffmpeg_path: &str, path: &str, per_second: u32) -> Result<Vec<f32>, String> {
    let per_second = per_second.clamp(1, 1000);
    let mut cmd = ffmpeg::background_command(ffmpeg_path);
    cmd.args(["-loglevel", "error"]);
    ffmpeg::add_input(&mut cmd, path);
    cmd.args(["-map", "0:a:0", "-vn", "-sn", "-ac", "1", "-ar", &RATE.to_string(), "-f", "s16le", "pipe:1"]);
    let mut proc = ffmpeg::spawn(cmd).map_err(|e| format!("could not run FFmpeg: {e}"))?;
    let mut out = proc.take_output().unwrap();
    let bucket = (RATE / per_second) as usize;
    let mut peaks = Vec::new();
    let mut bytes = Vec::new();
    out.read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    let (mut peak, mut count) = (0i32, 0usize);
    for p in bytes.as_chunks::<2>().0 {
        peak = peak.max((i16::from_le_bytes(*p) as i32).abs());
        count += 1;
        if count == bucket {
            peaks.push(peak as f32 / 32768.0);
            peak = 0;
            count = 0;
        }
    }
    if count > 0 {
        peaks.push(peak as f32 / 32768.0);
    }
    Ok(peaks)
}

/// How often sound is read for `sides`: often enough for its highest pitches.
const FULL_RATE: u32 = 48_000;
/// How many slices of the close look make one of the wide look.
pub const WIDE: usize = 20;

/// The shape of a file's sound on each side, for drawing it at any size.
#[derive(Default)]
pub struct Sides {
    /// For every slice, for every side: its lowest and its highest point.
    pub close: Vec<i16>,
    /// The same for every `WIDE` slices together, and how loud they are on the whole (RMS).
    pub wide: Vec<i16>,
}

/// One side of the sound, slice by slice.
#[derive(Clone)]
struct Side {
    last: i16,
    slice: [i16; 2],
    whole: [i16; 2],
    power: f64,
}

const NOTHING: [i16; 2] = [i16::MAX, i16::MIN];

impl Side {
    fn hear(&mut self, s: i16) {
        self.slice = [self.slice[0].min(s), self.slice[1].max(s)];
        self.power += f64::from(s) * f64::from(s);
    }

    /// Ends a slice. The next one starts where this one stops, so that the drawn line never breaks.
    fn end_slice(&mut self) -> [i16; 2] {
        let done = std::mem::replace(&mut self.slice, [self.last; 2]);
        self.whole = [self.whole[0].min(done[0]), self.whole[1].max(done[1])];
        done
    }

    fn end_whole(&mut self, heard: usize) -> [i16; 3] {
        let [low, high] = std::mem::replace(&mut self.whole, NOTHING);
        let power = std::mem::take(&mut self.power);
        [low, high, (power / heard as f64).sqrt() as i16]
    }
}

/// Takes in sound as it comes and makes `Sides` of it.
struct Shaper {
    out: Sides,
    sides: Vec<Side>,
    slice: usize,
    heard: usize, // moments since the last end of a wide slice
}

impl Shaper {
    fn new(sides: usize, slice: usize) -> Shaper {
        let side = Side { last: 0, slice: NOTHING, whole: NOTHING, power: 0.0 };
        Shaper { out: Sides::default(), sides: vec![side; sides], slice, heard: 0 }
    }

    /// One moment of the sound, with a sample for each side.
    fn hear(&mut self, moment: impl Iterator<Item = i16>) {
        for (side, s) in self.sides.iter_mut().zip(moment) {
            side.hear(s);
            side.last = s;
        }
        self.heard += 1;
        if self.heard.is_multiple_of(self.slice) {
            self.end_slice();
        }
        if self.heard == self.slice * WIDE {
            self.end_whole();
        }
    }

    fn end_slice(&mut self) {
        self.out.close.extend(self.sides.iter_mut().flat_map(Side::end_slice));
    }

    fn end_whole(&mut self) {
        let heard = std::mem::take(&mut self.heard);
        self.out.wide.extend(self.sides.iter_mut().flat_map(|s| s.end_whole(heard)));
    }

    fn finish(mut self) -> Sides {
        if !self.heard.is_multiple_of(self.slice) {
            self.end_slice();
        }
        if self.heard > 0 {
            self.end_whole();
        }
        self.out
    }
}

/// The shape of the file's first sound track in slices of 1/`per_second`, for one side (mixed
/// together) or for left and right apart.
pub fn sides(ffmpeg_path: &str, path: &str, stereo: bool, per_second: u32) -> Result<Sides, String> {
    let count = if stereo { 2 } else { 1 };
    let mut cmd = ffmpeg::background_command(ffmpeg_path);
    cmd.args(["-loglevel", "error"]);
    ffmpeg::add_input(&mut cmd, path);
    cmd.args(["-map", "0:a:0", "-vn", "-sn", "-ac", &count.to_string()]);
    cmd.args(["-ar", &FULL_RATE.to_string(), "-f", "s16le", "pipe:1"]);
    let mut proc = ffmpeg::spawn(cmd).map_err(|e| format!("could not run FFmpeg: {e}"))?;
    let mut out = proc.take_output().unwrap();
    let mut shaper = Shaper::new(count, (FULL_RATE / per_second.clamp(50, 1000)) as usize);
    // Read bit by bit: an hour of sound is far too much to hold at once.
    let mut bytes = Vec::with_capacity(1 << 18);
    while (&mut out).take(1 << 18).read_to_end(&mut bytes).map_err(|e| e.to_string())? > 0 {
        for moment in bytes.chunks_exact(2 * count) {
            shaper.hear(moment.as_chunks::<2>().0.iter().map(|s| i16::from_le_bytes(*s)));
        }
        bytes.clear();
    }
    Ok(shaper.finish())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_side_has_a_shape_of_its_own() {
        let mut shaper = Shaper::new(2, 2);
        for i in 0..42i16 {
            shaper.hear([i, -100].into_iter());
        }
        let sides = shaper.finish();
        assert_eq!(sides.close.len(), 21 * 4);
        assert_eq!(sides.close[..8], [0, 1, -100, -100, 1, 3, -100, -100], "a slice starts where the last one stopped");
        assert_eq!(sides.wide.len(), 2 * 6);
        assert_eq!(sides.wide[..2], [0, 39]);
        assert_eq!(sides.wide[3..6], [-100, -100, 100]);
        assert_eq!(sides.wide[6..8], [39, 41], "the rest at the end");
    }

    #[test]
    fn no_sound_has_no_shape() {
        let sides = Shaper::new(1, 48).finish();
        assert!(sides.close.is_empty() && sides.wide.is_empty());
    }
}
