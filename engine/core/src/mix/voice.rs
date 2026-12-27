//! One clip: its sound at the clip's speed, through its effects and its transitions, read ahead
//! until there is enough for the piece being mixed.

use super::bent::Bent;
use super::blend::Blends;
use super::pages::{NewVoice, Pages, VoicePage, FADE_STEP};
use super::source::{Got, Studio, Tape};
use super::through::Through;
use super::PAGE;
use crate::sound::frames_mut;

#[derive(Clone)]
pub struct Voice {
    /// The next sample frame of its track that it gives, and its last.
    at: i64,
    end: i64,
    /// Sound that is ready to be mixed.
    kept: Vec<f32>,
    /// Samples that came too late, and are skipped once they do.
    owed: usize,
    sound: ClipSound,
}

/// The sound of a clip from its start on, a page at a time.
#[derive(Clone)]
struct ClipSound {
    pages: Pages<VoicePage>,
    /// Pages of it that were read, and sample frames that came out of the effects.
    read: usize,
    given: usize,
    tape: Tape,
    bent: Option<Bent>,
    /// What was read of the next page.
    raw: Vec<f32>,
    /// It goes on in silence once the file is over.
    endless: bool,
    is_over: bool,
    /// Sample frames still to come from the effects once the file is over.
    rest: Option<usize>,
    through: Through,
    blends: Blends,
}

impl Voice {
    pub fn new(new: &NewVoice, studio: &mut Studio) -> Voice {
        let sound = ClipSound {
            pages: Pages::new(new.stream),
            read: 0,
            given: 0,
            tape: studio.open(new),
            bent: new.bend.map(Bent::new),
            raw: Vec::new(),
            endless: new.endless,
            is_over: false,
            rest: None,
            through: Through::default(),
            blends: Blends::default(),
        };
        Voice { at: new.at, end: new.end, kept: Vec::new(), owed: 0, sound }
    }

    pub fn stream(&self) -> u32 {
        self.sound.pages.stream()
    }

    pub fn is_done(&self) -> bool {
        self.at >= self.end
    }

    /// Reads on until there is sound up to sample frame `until`, or no more. False: not yet. In
    /// a `hurry`, what isn't there yet is silent instead.
    pub fn fill(&mut self, until: i64, studio: &mut Studio, hurry: &mut bool) -> bool {
        self.sound.pages.collect(&mut studio.inbox.voices);
        loop {
            let need = 2 * (until.min(self.end) - self.at).max(0) as usize;
            if self.kept.len() >= need {
                return true;
            }
            match self.sound.next_page(studio) {
                Got::Sound(s) => {
                    let late = self.owed.min(s.len());
                    self.owed -= late;
                    self.kept.extend_from_slice(&s[late..]);
                }
                // The file's sound ends before the clip does.
                Got::Over => self.end = self.at + (self.kept.len() / 2) as i64,
                Got::Later => {
                    studio.waiting_for = Some(self.stream());
                    if !*hurry {
                        return false;
                    }
                    self.owed += need - self.kept.len();
                    self.kept.resize(need, 0.0);
                }
            }
        }
    }

    /// Adds what it has to `out`, which starts at sample frame `from` of its track.
    pub fn add_to(&mut self, out: &mut [f32], from: i64) {
        let until = from + (out.len() / 2) as i64;
        let count = (until.min(self.end) - self.at).max(0) as usize;
        let off = (self.at - from).max(0) as usize;
        for (to, v) in out.iter_mut().skip(2 * off).zip(self.kept.drain(..2 * count)) {
            *to += v;
        }
        self.at += count as i64;
    }
}

impl ClipSound {
    /// What comes out for the next page that is read.
    fn next_page(&mut self, studio: &mut Studio) -> Got<Vec<f32>> {
        while self.rest != Some(0) {
            let page = self.pages.at(self.read);
            let Some(page) = studio.expect(page, "a clip") else { return Got::Over };
            if !self.read_file(&page, studio) {
                return Got::Later;
            }
            let after = self.raw.split_off(self.raw.len().min(2 * PAGE));
            let mut s = std::mem::replace(&mut self.raw, after);
            if self.is_over && s.len() < 2 * PAGE {
                let rest = self.rest.get_or_insert(page.effects.delay);
                let tail = (*rest).min(PAGE - s.len() / 2);
                *rest -= tail;
                s.resize(s.len() + 2 * tail, 0.0);
            }
            self.read += 1;
            let mut s = self.through.run(s, &page.effects, studio);
            if !s.is_empty() {
                self.shape(&mut s);
                return Got::Sound(s);
            }
        }
        Got::Over
    }

    /// Reads the clip's own sound for a page. False if it isn't all decoded yet.
    fn read_file(&mut self, page: &VoicePage, studio: &mut Studio) -> bool {
        while self.raw.len() < 2 * PAGE && !self.is_over {
            let got = match &mut self.bent {
                None => self.tape.read(studio, &mut self.raw),
                Some(bent) => bent.next_piece(&mut self.tape, &page.goals, &mut self.raw, studio),
            };
            match got {
                Got::Sound(()) => {}
                Got::Later => return false,
                Got::Over if self.endless => self.raw.resize(2 * PAGE, 0.0),
                Got::Over => self.is_over = true,
            }
        }
        true
    }

    /// Puts what the transitions do on the next sound that comes out.
    fn shape(&mut self, mut s: &mut [f32]) {
        while !s.is_empty() {
            let (number, from) = (self.given / PAGE, self.given % PAGE);
            let (part, after) = s.split_at_mut(s.len().min(2 * (PAGE - from)));
            if let Some(page) = self.pages.at(number) {
                shape_part(part, from, &page, &mut self.blends);
            }
            self.given += part.len() / 2;
            s = after;
        }
        self.pages.forget_before(self.read.min(self.given / PAGE));
    }
}

/// `s` starts at sample frame `from` of the page.
fn shape_part(s: &mut [f32], from: usize, page: &VoicePage, blends: &mut Blends) {
    for (first, gains) in &page.cuts {
        for (i, g) in (*first..).zip(gains) {
            if let Some(q) = i.checked_sub(from).and_then(|i| frames_mut(s).get_mut(i)) {
                *q = q.map(|v| (v as f64 * g) as f32);
            }
        }
    }
    for sweep in &page.sweeps {
        blends.sweep(s, from, sweep);
    }
    if let Some(echo) = &page.echo {
        blends.echo(s, from, echo);
    }
    if !page.fades.is_empty() {
        for (i, q) in (from..).zip(frames_mut(s)) {
            let g = page.fades.get(i / FADE_STEP).unwrap_or(&1.0);
            *q = q.map(|v| (v as f64 * g) as f32);
        }
    }
}
