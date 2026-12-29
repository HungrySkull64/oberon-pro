//! Reading the sound that a clip is made of, as it gets decoded, with a way back.

use super::back::Backwards;
use super::desk::Desk;
use super::mixer::Order;
use super::pages::{Inbox, NewVoice, Opening, Reading};
use crate::player::{Player, PlayerConfig};
use crate::time::Rate;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock, PoisonError};

/// What asking for more sound gives.
pub enum Got<T> {
    Sound(T),
    /// It isn't decoded that far yet.
    Later,
    Over,
}

/// What everything in the mix works with.
#[derive(Default)]
pub struct Studio {
    ffmpeg: String,
    pub inbox: Inbox,
    /// The clips opened lately, so that going back to before one was doesn't open it anew.
    born: HashMap<u32, (Tape, usize)>,
    /// Counts the pieces of the mix.
    pub now: usize,
    /// The clip whose sound was waited for last.
    pub waiting_for: Option<u32>,
    /// Something that shouldn't happen, for the app to tell.
    pub trouble: Option<String>,
}

impl Studio {
    pub fn new(ffmpeg: &str) -> Studio {
        Studio { ffmpeg: ffmpeg.into(), ..Studio::default() }
    }

    /// Starts reading a clip, or goes back to its start.
    pub fn open(&mut self, voice: &NewVoice) -> Tape {
        if let Some((tape, _)) = self.born.get(&voice.stream) {
            return tape.clone();
        }
        let reader = match &voice.reading {
            Reading::Forwards(opening) => self.reader(opening),
            Reading::Backwards => Reader::Backwards(Backwards::new(voice.stream)),
        };
        let tape = Tape::new(reader);
        self.born.insert(voice.stream, (tape.clone(), self.now));
        tape
    }

    /// Lets go of what nobody goes back to any more, clips opened over `keep` pieces ago, and of
    /// pages for clips that are over.
    pub fn tidy(&mut self, keep: usize) {
        self.born.retain(|_, (_, opened)| *opened + keep >= self.now);
        self.inbox.throw_away();
    }

    pub fn unpack(&mut self, order: Order) {
        let inbox = &mut self.inbox;
        order.ends.into_iter().for_each(|x| inbox.ends.put(x));
        order.mixes.into_iter().for_each(|x| inbox.mixes.put(x));
        order.strips.into_iter().for_each(|x| inbox.strips.put(x));
        order.voices.into_iter().for_each(|x| inbox.voices.put(x));
        order.backs.into_iter().for_each(|x| inbox.backs.put(x));
    }

    /// Goes back to before piece `number`.
    pub fn back_to(&mut self, number: usize) {
        self.now = number;
        // The app sends them again, but not what is still waiting here for a placed sequence.
        self.inbox.over.clear();
    }

    pub fn reader(&mut self, opening: &Opening) -> Reader {
        match opening {
            Opening::File { path, start } => {
                let mut player = Player::new(sound_only(&self.ffmpeg, path));
                if let Err(e) = player.start(*start) {
                    self.trouble = Some(format!("Can't read the sound of a file: {e}"));
                    return Reader::Nothing;
                }
                Reader::File(player)
            }
            Opening::Edit { stream, frames } => Reader::Edit(Box::new(Desk::new(*stream)), *frames),
            #[cfg(test)]
            Opening::Given(given) => Reader::Given(given.clone()),
        }
    }

    /// A page that should be here.
    pub fn expect<T>(&mut self, page: Option<Arc<T>>, what: &str) -> Option<Arc<T>> {
        if page.is_none() {
            self.trouble = Some(format!("The mixer has no page for {what}"));
        }
        page
    }
}

fn sound_only(ffmpeg: &str, path: &str) -> PlayerConfig {
    PlayerConfig {
        ffmpeg: ffmpeg.into(),
        path: path.into(),
        width: 2,
        height: 2,
        rate: Rate { num: 30, den: 1 },
        has_video: false,
        has_audio: true,
        still: false,
        fine: false,
        deep: false,
        full_range: false,
        raw: false,
    }
}

const AT_ONCE: usize = 24000; // samples asked of a file

pub enum Reader {
    File(Player),
    /// Another edit, and the sample frames until its end.
    Edit(Box<Desk>, usize),
    Backwards(Backwards),
    /// A file that can't be read: the rest of the mix goes on without it.
    Nothing,
    /// Sound that is there already, as the tests have.
    #[cfg(test)]
    Given(super::tests::Given),
}

impl Reader {
    pub fn read(&mut self, studio: &mut Studio) -> Got<Vec<f32>> {
        match self {
            Reader::File(player) => {
                let s = player.read_audio(AT_ONCE);
                match s.is_empty() {
                    false => Got::Sound(s),
                    true if player.ended() => Got::Over,
                    true => Got::Later,
                }
            }
            Reader::Edit(_, 0) => Got::Over,
            Reader::Edit(desk, left) => {
                // It waits for its own files, whatever hurry there is.
                let Some(mut piece) = desk.read(studio, &mut false) else { return Got::Later };
                piece.sound.truncate(2 * *left);
                *left -= piece.sound.len() / 2;
                Got::Sound(piece.sound)
            }
            Reader::Nothing => Got::Over,
            Reader::Backwards(back) => back.read(studio),
            #[cfg(test)]
            Reader::Given(given) => given.read(),
        }
    }
}

/// A reader that can be gone back in: a copy of a tape goes on from where it was made. The
/// pieces read are a chain that is only held on to by the tapes, so those nobody can go back to
/// are let go.
#[derive(Clone)]
pub struct Tape {
    here: Arc<Link>,
    reader: Arc<Mutex<Reader>>,
}

#[derive(Default)]
struct Link {
    /// A piece and what comes after it, once it is read.
    read: OnceLock<(Vec<f32>, Arc<Link>)>,
}

/// One by one: left to itself, a long chain would be let go from inside each other, and run out
/// of stack.
impl Drop for Link {
    fn drop(&mut self) {
        let mut next = self.read.take().map(|(_, next)| next);
        while let Some(mut link) = next.and_then(|n| Arc::try_unwrap(n).ok()) {
            next = link.read.take().map(|(_, next)| next);
        }
    }
}

impl Tape {
    pub fn new(reader: Reader) -> Tape {
        Tape { here: Arc::default(), reader: Arc::new(Mutex::new(reader)) }
    }

    /// Adds the next piece to `to`.
    pub fn read(&mut self, studio: &mut Studio, to: &mut Vec<f32>) -> Got<()> {
        if self.here.read.get().is_none() {
            let mut reader = self.reader.lock().unwrap_or_else(PoisonError::into_inner);
            match reader.read(studio) {
                Got::Sound(s) => self.here.read.get_or_init(|| (s, Arc::default())),
                Got::Later => return Got::Later,
                Got::Over => return Got::Over,
            };
        }
        let here = self.here.clone();
        if let Some((s, next)) = here.read.get() {
            to.extend_from_slice(s);
            self.here = next.clone();
        }
        Got::Sound(())
    }
}
