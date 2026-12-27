//! A clip's sound stretched to follow the clip's speed or a beat (sound/stretch.rs), a piece at
//! a time.

use super::pages::Bend;
use super::source::{Got, Studio, Tape};
use crate::sound::stretch::{stretch, Heard, PIECE};

/// A piece starts at most this far from where it should be, to join well. The app knows it as
/// STRETCH_REACH (src/app/sound/stretch.js).
const REACH: i64 = 564;
/// Sample frames that are worth moving the rest of the sound for.
const WORTH_FORGETTING: i64 = 24000;

#[derive(Clone)]
pub struct Bent {
    /// The media's sound around where it is, from the media's sample frame `first` on.
    heard: Vec<f32>,
    first: i64,
    /// Where the piece before would carry on.
    next: i64,
}

impl Bent {
    pub fn new(bend: Bend) -> Bent {
        Bent { heard: Vec::new(), first: bend.first, next: bend.next }
    }

    fn end(&self) -> i64 {
        self.first + (self.heard.len() / 2) as i64
    }

    /// Adds the next piece of a page to `raw`, which has those before it. `goals`: where in the
    /// media the pieces of the page belong, and the one after them.
    pub fn next_piece(&mut self, tape: &mut Tape, goals: &[i64], raw: &mut Vec<f32>, studio: &mut Studio) -> Got<()> {
        let made = raw.len() / (2 * PIECE);
        let Some(&[goal, after]) = goals.get(made..).and_then(|goals| goals.first_chunk()) else {
            studio.trouble = Some("The mixer doesn't know where a stretched clip goes on".into());
            return Got::Over;
        };
        while self.end() < self.next.max(goal + REACH) + PIECE as i64 {
            match tape.read(studio, &mut self.heard) {
                Got::Sound(()) => {}
                Got::Later => return Got::Later,
                Got::Over if goal >= self.end() => return Got::Over,
                Got::Over => break,
            }
        }
        let piece = stretch(Heard { sound: &self.heard, first: self.first }, self.next, &[goal, after]);
        raw.extend(piece.sound);
        self.next = piece.next;
        self.forget_before(self.next.min(after) - 4 * REACH);
        Got::Sound(())
    }

    fn forget_before(&mut self, n: i64) {
        let gone = n.min(self.end()) - self.first;
        if gone >= WORTH_FORGETTING {
            self.heard.drain(..2 * gone as usize);
            self.first += gone;
        }
    }
}
