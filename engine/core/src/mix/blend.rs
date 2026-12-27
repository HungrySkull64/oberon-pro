//! What mixing one song into the next does to the sound of both (src/app/sound/mixes.js).

use super::pages::{Echo, Sweep};
use crate::sound::filter::{shape, Filter, Kind};
use crate::sound::line::Line;
use crate::sound::{frames_mut, RATE};

pub const STEP: usize = 64; // sample frames a moving filter holds still for
const NARROW: f64 = 0.71;
const ECHO_FEED: f64 = 0.62; // how loud each echo is beside the one before
const ECHO_DULL: f64 = 0.45;
const LONGEST_BEAT: usize = 60 * RATE as usize; // of the slowest song, played as slowly as can be
const ECHO_OPENS: f64 = 0.004 * RATE; // sample frames from the song to only its echo

/// What a clip's blends remember.
#[derive(Clone, Default)]
pub struct Blends {
    sweeps: [[Filter; 2]; 2],
    echo: Option<(Line, [f64; 2])>,
}

impl Blends {
    /// Filters `s`, which starts at sample frame `from` of a page.
    pub fn sweep(&mut self, s: &mut [f32], from: usize, sweep: &Sweep) {
        let filters = &mut self.sweeps[sweep.side.min(1)];
        let kind = if sweep.is_high_pass { Kind::HighPass } else { Kind::LowPass };
        let mut place = from + sweep.into;
        let mut rest = s;
        while !rest.is_empty() {
            let count = (STEP - place % STEP).min(rest.len() / 2);
            let (part, after) = rest.split_at_mut(2 * count);
            let step = place / STEP;
            place += count;
            rest = after;
            let (hz, much) = (sweep.hz.get(step).unwrap_or(&0.0), sweep.much.get(step).unwrap_or(&1.0));
            if *hz <= 0.0 {
                continue;
            }
            let dry = part.to_vec();
            let f = shape(kind, *hz, NARROW, 0.0);
            filters.iter_mut().for_each(|filter| filter.run(part, &f));
            if *much < 1.0 {
                for (v, dry) in part.iter_mut().zip(dry) {
                    *v = (dry as f64 + (*v - dry) as f64 * much) as f32;
                }
            }
        }
    }

    /// Lets the song through until the cut, then only its last beat, over and over, quieter and
    /// duller each time.
    pub fn echo(&mut self, s: &mut [f32], from: usize, echo: &Echo) {
        let back = echo.back.min(LONGEST_BEAT);
        let (line, low) = self.echo.get_or_insert_with(|| (Line::new(back + 2), [0.0; 2]));
        for (i, q) in frames_mut(s).iter_mut().enumerate() {
            let since = (from + i) as f64 - echo.cut;
            let open = (1.0 - since / ECHO_OPENS).clamp(0.0, 1.0);
            for (ch, v) in q.iter_mut().enumerate() {
                let heard = line.read(ch, back as f64) * (1.0 - open);
                low[ch] += ECHO_DULL * (heard - low[ch]);
                *v = (*v as f64 * open + low[ch] * ECHO_FEED) as f32;
            }
            line.write(q[0] as f64, q[1] as f64);
            line.step();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_beat_that_makes_no_sense_takes_no_more_room_than_the_longest() {
        let mut blend = Blends::default();
        let mut s = [0.5f32; 64];
        blend.echo(&mut s, 0, &Echo { cut: 0.0, back: usize::MAX });
        assert!(s.iter().all(|x| x.is_finite()));
    }
}
