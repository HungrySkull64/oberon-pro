//! An edit's sound: its tracks, each at its level and side, added up and through the effects of
//! the whole mix. It has no end: after the last clip comes silence, with what the effects hold.

use super::duck::Ducking;
use super::pages::{EndPage, MixPage, Pages};
use super::source::Studio;
use super::strip::Strip;
use super::through::Through;
use super::PAGE;
use crate::sound::loudness::Loudness;
use crate::sound::{db_gain, frames, frames_mut};
use std::collections::HashMap;

/// Sample frames (10 ms) that share one number in the meters.
const METER_STEP: usize = 480;

/// How loud a page was, for the meters: the peaks of left and right by turns.
#[derive(Clone)]
pub struct Peaks {
    /// The track's stream, or the edit's for the whole mix.
    pub stream: u32,
    pub page: usize,
    pub peaks: Vec<f32>,
}

/// A page of the finished mix.
#[derive(Default)]
pub struct Piece {
    pub sound: Vec<f32>,
    pub meters: Vec<Peaks>,
    /// Of the whole mix, the power of each tenth of a second that is complete, and the sample
    /// frames before this page that the first of them began with.
    pub powers: Vec<f64>,
    pub waiting: usize,
    /// Something in it is silent that shouldn't be, for the app to tell.
    pub trouble: Option<String>,
}

#[derive(Clone)]
pub struct Desk {
    mixes: Pages<MixPage>,
    ends: Pages<EndPage>,
    strips: HashMap<u32, (Strip, Ducking)>,
    /// Pages that were added up, and those given out.
    read: usize,
    given: usize,
    through: Through,
    /// Mixed sound that isn't given out yet.
    kept: Vec<f32>,
    /// What the meters show of the pages added up for the next piece.
    noted: Vec<Peaks>,
    ears: Loudness,
}

impl Desk {
    pub fn new(stream: u32) -> Desk {
        Desk {
            mixes: Pages::new(stream),
            ends: Pages::new(stream),
            strips: HashMap::new(),
            read: 0,
            given: 0,
            through: Through::default(),
            kept: Vec::new(),
            noted: Vec::new(),
            ears: Loudness::default(),
        }
    }

    /// The next page of the mix. None: not all of it is decoded yet. A `hurry` is over once
    /// there is a piece.
    pub fn read(&mut self, studio: &mut Studio, hurry: &mut bool) -> Option<Piece> {
        self.mixes.collect(&mut studio.inbox.mixes);
        self.ends.collect(&mut studio.inbox.ends);
        let mut has_meters = false;
        while self.kept.len() < 2 * PAGE {
            let page = self.mixes.at(self.read);
            let page = studio.expect(page, "the mix")?;
            if !self.fill_strips(&page, studio, hurry) {
                return None;
            }
            has_meters = page.has_meters;
            let sum = self.add_up(&page);
            self.kept.extend(self.through.run(sum, &page.effects, studio));
            self.read += 1;
            self.mixes.forget_before(self.read);
        }
        let sound = self.kept.drain(..2 * PAGE).collect();
        let mut piece = Piece { sound, meters: std::mem::take(&mut self.noted), ..Piece::default() };
        let end = self.ends.at(self.given);
        let end = studio.expect(end, "the end of the mix")?;
        finish(&mut piece.sound, &end);
        if has_meters {
            piece.meters.push(Peaks { stream: self.ends.stream(), page: self.given, peaks: peaks_of(&piece.sound) });
            piece.waiting = self.ears.waiting();
            piece.powers = self.ears.hear(&piece.sound);
        }
        self.given += 1;
        self.ends.forget_before(self.given);
        *hurry = false;
        Some(piece)
    }

    fn fill_strips(&mut self, page: &MixPage, studio: &mut Studio, hurry: &mut bool) -> bool {
        // All of them are asked, so that they decode side by side.
        let mut is_there = true;
        for level in &page.strips {
            let (strip, _) =
                self.strips.entry(level.stream).or_insert_with(|| (Strip::new(level.stream), Ducking::default()));
            is_there &= strip.fill(studio, hurry);
        }
        is_there
    }

    fn add_up(&mut self, page: &MixPage) -> Vec<f32> {
        // Tracks are heard by others before anything is turned down: two can make way for
        // each other.
        let mut heard = HashMap::new();
        for level in &page.strips {
            if let Some((strip, _)) = self.strips.get_mut(&level.stream) {
                heard.insert(level.stream, strip.take());
            }
        }
        let mut sum = vec![0f32; 2 * PAGE];
        for level in &page.strips {
            let Some((strip, ducking)) = self.strips.get_mut(&level.stream) else { continue };
            let Some(mut s) = heard.get(&strip.stream()).cloned() else { continue };
            if let Some(duck) = &level.duck {
                if let Some(key) = heard.get(&duck.under) {
                    ducking.run(&mut s, key, duck.by, duck.back);
                }
            }
            for (to, q) in frames_mut(&mut sum).iter_mut().zip(frames_mut(&mut s)) {
                *q = [(q[0] as f64 * level.left) as f32, (q[1] as f64 * level.right) as f32];
                *to = [to[0] + q[0], to[1] + q[1]];
            }
            if page.has_meters {
                self.noted.push(Peaks { stream: strip.stream(), page: self.read, peaks: peaks_of(&s) });
            }
        }
        sum
    }
}

/// The volume of the whole mix, and both sides made one if it is to be mono.
fn finish(s: &mut [f32], end: &EndPage) {
    let g = db_gain(end.volume);
    for q in frames_mut(s) {
        *q = q.map(|v| (v as f64 * g) as f32);
        if end.is_mono {
            *q = [((q[0] as f64 + q[1] as f64) / 2.0) as f32; 2];
        }
    }
}

fn peaks_of(s: &[f32]) -> Vec<f32> {
    let steps = s.chunks(2 * METER_STEP);
    steps.flat_map(|s| frames(s).iter().fold([0f32; 2], |[l, r], q| [l.max(q[0].abs()), r.max(q[1].abs())])).collect()
}
