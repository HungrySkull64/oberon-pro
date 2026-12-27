//! A podcast or talk recorded on several microphones or cameras: which recording has what,
//! who is talking when, and when anyone is. It goes by how loud each one is.
//! src/app/touchup/stack.js uses it.

mod roles;
mod runs;
mod turns;

pub use roles::Role;
pub use runs::{loud_runs, Run};

use runs::{at_share, joined, sorted_part, SPLITS};

/// One recording. Times are in seconds.
pub struct Layer<'a> {
    /// How loud it is, `per_second` times a second, from the time everything is counted from.
    pub peaks: &'a [f32],
    /// Where it lies.
    pub from: f64,
    pub to: f64,
    /// How many words are heard in it, if known.
    pub words: Option<usize>,
    /// It has a picture too.
    pub pictured: bool,
}

/// What a recording turns out to be.
#[derive(Debug)]
pub struct Read {
    pub role: Role,
    /// How loud its own voice is.
    pub loud: f64,
    /// When its own person talks, if it is someone's.
    pub turns: Vec<Run>,
}

#[derive(Debug)]
pub struct Talk {
    pub layers: Vec<Read>,
    /// How loud it is over all of them but the music, each next to its own voice.
    pub loudest: Vec<f32>,
    /// When anything but music is heard. A recording that only hears what the others do
    /// doesn't count.
    pub heard: Vec<Run>,
}

/// How loud a layer is when it is the one talking, and how far that is above its room (dB).
struct Voice {
    loud: f64,
    above: f64,
}

impl Voice {
    fn of(l: &Layer, per_second: f64) -> Voice {
        let part = sorted_part(l.peaks, per_second, l.from, l.to);
        let at = |share| at_share(&part, share).max(1e-5);
        Voice { loud: at(0.97), above: 20.0 * (at(0.97) / at(0.1)).log10() }
    }
}

pub fn read(layers: &[Layer], per_second: f64) -> Talk {
    let voices: Vec<Voice> = layers.iter().map(|l| Voice::of(l, per_second)).collect();
    let roles = roles::roles(layers, &voices, per_second);
    let own: Vec<usize> = (0..layers.len()).filter(|i| roles[*i] == Role::Talk).collect();
    let mut turns = vec![Vec::new(); layers.len()];
    for (i, list) in own.iter().zip(turns::turns(layers, &voices, &own, per_second)) {
        turns[*i] = list;
    }
    let heard = layers.iter().zip(&roles).filter(|(_, r)| matches!(r, Role::Talk | Role::Sound));
    let runs = heard.flat_map(|(l, _)| loud_runs(l.peaks, per_second, l.from, l.to, SPLITS)).collect();
    let loudest = loudest(layers, &voices, &roles);
    let read = |((role, voice), turns): ((Role, Voice), _)| Read { role, loud: voice.loud, turns };
    Talk { layers: roles.into_iter().zip(voices).zip(turns).map(read).collect(), loudest, heard: joined(runs, SPLITS) }
}

fn loudest(layers: &[Layer], voices: &[Voice], roles: &[Role]) -> Vec<f32> {
    let mut out = vec![0f32; layers.iter().map(|l| l.peaks.len()).max().unwrap_or(0)];
    for ((l, voice), _) in layers.iter().zip(voices).zip(roles).filter(|(_, r)| **r != Role::Music) {
        for (o, p) in out.iter_mut().zip(l.peaks) {
            *o = o.max((f64::from(*p) / voice.loud.max(0.01)).min(1.0) as f32);
        }
    }
    out
}

/// Which step a time is, however far off it is.
fn step(v: f64) -> usize {
    v.max(0.0) as usize
}

#[cfg(test)]
mod tests;
