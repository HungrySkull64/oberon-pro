//! What the app says about the mix, a page of `PAGE` sample frames at a time, and the inbox
//! where pages wait for whoever they are for: a stream, which is a clip, a track or an edit.

use super::mixer::Numbered;
use crate::sound::chain::Step;
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::sync::Arc;

/// Effects on a page of sound.
#[derive(Default)]
pub struct Effects {
    pub steps: Vec<Step>,
    /// Sample frames they hold sound back by, together.
    pub delay: usize,
}

/// Where a sound comes from.
#[derive(Clone)]
pub enum Opening {
    /// A file, from a time in seconds on.
    File { path: String, start: f64 },
    /// Another edit, whose stream this is, for so many sample frames.
    Edit { stream: u32, frames: usize },
    /// Sound that is there already, for tests.
    #[cfg(test)]
    Given(super::tests::Given),
}

/// How a clip is read.
#[derive(Clone)]
pub enum Reading {
    Forwards(Opening),
    /// From last to first, in pieces: see `BackPage`.
    Backwards,
}

/// The sound of a clip that is stretched starts with the media's sample frame `first`; `next` is
/// the one heard first.
#[derive(Clone, Copy)]
pub struct Bend {
    pub first: i64,
    pub next: i64,
}

/// A clip starts to be read, a little before it is heard.
#[derive(Clone)]
pub struct NewVoice {
    pub stream: u32,
    pub reading: Reading,
    pub bend: Option<Bend>,
    /// It goes on in silence once its own sound is over, as an echo of it does.
    pub endless: bool,
    /// The sample frames of its track between which it is heard.
    pub at: i64,
    pub end: i64,
}

/// A part of a recording that is read to be turned round: what sample frames `from` to `to` hold.
/// They follow each other from the end of the recording to its start, where `from` is 0.
pub struct BackPage {
    pub opening: Opening,
    /// Sample frames read before those that count.
    pub lead: usize,
    /// How many count, the first `join` of them overlapping the part heard next.
    pub frames: usize,
    pub join: usize,
    pub is_last: bool,
}

/// How loud a page is, a number for every `FADE_STEP` sample frames.
pub const FADE_STEP: usize = 256;

/// One of the two songs of a blend goes through a filter that moves.
pub struct Sweep {
    /// 0 for the song that arrives, 1 for the one that leaves.
    pub side: usize,
    pub is_high_pass: bool,
    /// Sample frames of the first step that were on the page before.
    pub into: usize,
    /// For each step of `blend::STEP` sample frames, where the filter is, in Hz (0: none), and
    /// how much of it is heard.
    pub hz: Vec<f64>,
    pub much: Vec<f64>,
}

/// The first of two songs stops at sample frame `cut` of the page and echoes on, a beat of `back`
/// sample frames over and over.
pub struct Echo {
    pub cut: f64,
    pub back: usize,
}

/// One clip.
#[derive(Default)]
pub struct VoicePage {
    pub effects: Effects,
    /// Where in the media the pieces of a stretched sound belong: see `sound::stretch`.
    pub goals: Vec<i64>,
    /// How loud single sample frames are, from one of the page on: the ends of a bare cut.
    pub cuts: Vec<(usize, Vec<f64>)>,
    pub sweeps: Vec<Sweep>,
    pub echo: Option<Echo>,
    /// Empty when it is at full volume.
    pub fades: Vec<f64>,
}

/// One track, before its fader.
#[derive(Default)]
pub struct StripPage {
    pub opens: Vec<NewVoice>,
    pub effects: Effects,
}

pub struct Duck {
    /// The stream of the track it makes way for.
    pub under: u32,
    /// How many dB down, and how many ms it takes to come back.
    pub by: f64,
    pub back: f64,
}

/// What a track adds to the mix.
pub struct StripLevel {
    pub stream: u32,
    pub left: f64,
    pub right: f64,
    pub duck: Option<Duck>,
}

/// All tracks together. Those not seen before start with this page.
#[derive(Default)]
pub struct MixPage {
    pub strips: Vec<StripLevel>,
    pub effects: Effects,
    /// Whether to note how loud everything is, for the meters.
    pub has_meters: bool,
}

/// The whole mix, as it is heard: its volume in dB.
pub struct EndPage {
    pub volume: f64,
    pub is_mono: bool,
}

/// Pages of one kind that wait for their streams.
pub struct Shelf<T>(HashMap<u32, BTreeMap<usize, Arc<T>>>);

impl<T> Default for Shelf<T> {
    fn default() -> Self {
        Shelf(HashMap::new())
    }
}

impl<T> Shelf<T> {
    pub fn put(&mut self, x: Numbered<T>) {
        self.0.entry(x.stream).or_default().insert(x.number, Arc::new(x.page));
    }
}

/// Everything the app sent that nobody has taken yet.
#[derive(Default)]
pub struct Inbox {
    pub ends: Shelf<EndPage>,
    pub mixes: Shelf<MixPage>,
    pub strips: Shelf<StripPage>,
    pub voices: Shelf<VoicePage>,
    pub backs: Shelf<BackPage>,
    /// Clips that are over: what still comes for them is thrown away.
    pub over: HashSet<u32>,
}

impl Inbox {
    pub fn throw_away(&mut self) {
        self.voices.0.retain(|stream, _| !self.over.contains(stream));
    }
}

/// The pages of one stream that are in use, by their number. A copy of it has them too, so what
/// goes back to a copy finds all that had come by then.
pub struct Pages<T> {
    stream: u32,
    first: usize,
    here: VecDeque<Arc<T>>,
}

impl<T> Clone for Pages<T> {
    fn clone(&self) -> Self {
        Pages { stream: self.stream, first: self.first, here: self.here.clone() }
    }
}

impl<T> Pages<T> {
    pub fn new(stream: u32) -> Self {
        Pages { stream, first: 0, here: VecDeque::new() }
    }

    pub fn stream(&self) -> u32 {
        self.stream
    }

    /// Takes what came for the stream.
    pub fn collect(&mut self, shelf: &mut Shelf<T>) {
        for (number, page) in shelf.0.remove(&self.stream).into_iter().flatten() {
            // One that is here already comes again after going back.
            if number == self.first + self.here.len() {
                self.here.push_back(page);
            }
        }
    }

    pub fn at(&self, number: usize) -> Option<Arc<T>> {
        self.here.get(number.checked_sub(self.first)?).cloned()
    }

    /// Lets go of the pages before `number`.
    pub fn forget_before(&mut self, number: usize) {
        while self.first < number && self.here.pop_front().is_some() {
            self.first += 1;
        }
    }
}
