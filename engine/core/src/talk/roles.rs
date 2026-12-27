//! What each recording has in it.

use super::{step, Layer, Voice};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Role {
    /// Someone's voice.
    Talk,
    /// It only hears what the others do, like a camera's own sound next to the microphones.
    Copy,
    /// It plays on, and isn't cut.
    Music,
    /// Anything else that is heard.
    Sound,
    /// A camera without talk.
    Idle,
}

/// Of the time, music is within 20 dB of its loudest.
const STEADY: f64 = 0.85;
/// Words a second; music has no more.
const SUNG: f64 = 0.5;
const FEW_WORDS: usize = 3;
/// dB between a voice and its room.
const CLEAR: f64 = 12.0;

/// How alike two layers rise and fall if they hear the same.
const SAME_EARS: f64 = 0.85;
/// Times a second they are compared.
const TENTHS: f64 = 10.0;

pub fn roles(layers: &[Layer], voices: &[Voice], per_second: f64) -> Vec<Role> {
    let role = |(l, voice)| role_of(l, voice, per_second);
    let mut roles: Vec<Role> = layers.iter().zip(voices).map(role).collect();
    mark_copies(layers, voices, &mut roles, per_second);
    roles
}

fn role_of(l: &Layer, voice: &Voice, per_second: f64) -> Role {
    if is_music(l, voice, per_second) {
        return Role::Music;
    }
    if l.words.map_or(voice.above > CLEAR, |n| n >= FEW_WORDS) {
        return Role::Talk;
    }
    if l.pictured {
        Role::Idle
    } else {
        Role::Sound
    }
}

fn is_music(l: &Layer, voice: &Voice, per_second: f64) -> bool {
    let sung = |n: usize| n as f64 / (l.to - l.from) > SUNG;
    if l.pictured || l.words.is_none_or(sung) || voice.loud <= 0.003 {
        return false;
    }
    let end = step((l.to * per_second).ceil()).min(l.peaks.len());
    let part = &l.peaks[step((l.from * per_second).floor()).min(end)..end];
    let near = part.iter().filter(|p| f64::from(**p) > voice.loud / 10.0).count();
    near as f64 > STEADY * part.len() as f64
}

/// Marks talking layers that only hear what the others together do. Heard as well, they
/// would echo. The clearest stay.
fn mark_copies(layers: &[Layer], voices: &[Voice], roles: &mut [Role], per_second: f64) {
    let levels: Vec<Vec<f32>> =
        layers.iter().zip(voices).map(|(l, voice)| rises_and_falls(l.peaks, voice.loud, per_second)).collect();
    loop {
        let on: Vec<usize> = (0..layers.len()).filter(|i| roles[*i] == Role::Talk).collect();
        if on.len() < 2 {
            return;
        }
        let copies = on.iter().copied().filter(|&i| {
            let others: Vec<&[f32]> = on.iter().filter(|j| **j != i).map(|j| &levels[*j][..]).collect();
            is_copy(&layers[i], &levels[i], &others)
        });
        match copies.reduce(|a, b| if voices[b].above < voices[a].above { b } else { a }) {
            Some(i) => roles[i] = Role::Copy,
            None => return,
        }
    }
}

fn is_copy(l: &Layer, mine: &[f32], others: &[&[f32]]) -> bool {
    let at = |list: &[f32], i: usize| list.get(i).copied().unwrap_or(FLOOR as f32);
    let rest: Vec<f32> = (0..mine.len()).map(|i| others.iter().fold(f32::MIN, |m, o| m.max(at(o, i)))).collect();
    let alone = mine.iter().zip(&rest).filter(|(db, r)| **db > -6.0 && f64::from(**r) < f64::from(**db) - 8.0);
    let end = step((l.to * TENTHS).floor()).min(mine.len());
    let part = step((l.from * TENTHS).floor()).min(end)..end;
    alone.count() as f64 / TENTHS < 1.0 && likeness(&mine[part.clone()], &rest[part]) > SAME_EARS
}

const FLOOR: f64 = -35.0;

/// How loud a layer is each tenth of a second, in dB below its own voice.
fn rises_and_falls(peaks: &[f32], loud: f64, per_second: f64) -> Vec<f32> {
    let each = per_second / TENTHS;
    let level = |i: usize| {
        let from = step((i as f64 * each).floor()).min(peaks.len());
        let to = step(((i + 1) as f64 * each).ceil()).clamp(from, peaks.len());
        let most = peaks[from..to].iter().fold(0f32, |m, p| m.max(*p));
        (20.0 * (f64::from(most) / loud + 1e-6).log10()).clamp(FLOOR, 0.0) as f32
    };
    (0..step((peaks.len() as f64 / each).ceil())).map(level).collect()
}

/// How alike two rows of numbers are: 1 is the same, 0 nothing in common.
fn likeness(x: &[f32], y: &[f32]) -> f64 {
    let n = x.len() as f64;
    let [mut sx, mut sy, mut xx, mut yy, mut xy] = [0f64; 5];
    for (a, b) in x.iter().zip(y) {
        let (a, b) = (f64::from(*a), f64::from(*b));
        sx += a;
        sy += b;
        xx += a * a;
        yy += b * b;
        xy += a * b;
    }
    let spread = ((xx - sx * sx / n) * (yy - sy * sy / n)).sqrt();
    if spread > 0.0 {
        (xy - sx * sy / n) / spread
    } else {
        0.0
    }
}
