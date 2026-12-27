//! A recording from last to first. Files can only be read forwards, so it is read in parts, the
//! last one first, and each is turned round. Parts overlap a little and are crossfaded, as some
//! files can't be read from an exact place.

use super::pages::{BackPage, Pages};
use super::source::{Got, Reader, Studio};
use crate::sound::frames;
use std::collections::VecDeque;
use std::sync::Arc;

const AHEAD: usize = 2; // parts read at the same time

pub struct Backwards {
    pages: Pages<BackPage>,
    parts: VecDeque<Part>,
    /// How many were opened, and whether that is all.
    opened: usize,
    is_all: bool,
    /// What the part before went on with, last to first.
    after: Vec<f32>,
}

struct Part {
    page: Arc<BackPage>,
    reader: Reader,
    s: Vec<f32>,
    is_over: bool,
}

impl Part {
    /// Reads on. True once it is all there; where the recording has no sound, it is silent.
    fn fill(&mut self, studio: &mut Studio) -> bool {
        let need = 2 * (self.page.lead + self.page.frames);
        while self.s.len() < need && !self.is_over {
            match self.reader.read(studio) {
                Got::Sound(s) => self.s.extend(s),
                Got::Later => return false,
                Got::Over => self.is_over = true,
            }
        }
        self.s.resize(need, 0.0);
        true
    }
}

impl Backwards {
    pub fn new(stream: u32) -> Backwards {
        Backwards { pages: Pages::new(stream), parts: VecDeque::new(), opened: 0, is_all: false, after: Vec::new() }
    }

    fn open_ahead(&mut self, studio: &mut Studio) {
        self.pages.collect(&mut studio.inbox.backs);
        while self.parts.len() < AHEAD && !self.is_all {
            let Some(page) = self.pages.at(self.opened) else { return };
            self.opened += 1;
            self.pages.forget_before(self.opened);
            self.is_all = page.is_last;
            let reader = studio.reader(&page.opening);
            self.parts.push_back(Part { page, reader, s: Vec::new(), is_over: false });
        }
    }

    pub fn read(&mut self, studio: &mut Studio) -> Got<Vec<f32>> {
        self.open_ahead(studio);
        if self.parts.is_empty() && !self.is_all {
            studio.trouble = Some("The mixer has no page for a clip that plays backwards".into());
        }
        // All of them, so they decode side by side.
        let is_there: Vec<bool> = self.parts.iter_mut().map(|part| part.fill(studio)).collect();
        match is_there.first() {
            None => return Got::Over,
            Some(false) => return Got::Later,
            Some(true) => {}
        }
        let Some(part) = self.parts.pop_front() else { return Got::Over };
        let mut s: Vec<f32> = frames(&part.s[2 * part.page.lead..]).iter().rev().flatten().copied().collect();
        let after = s.split_off(2 * (part.page.frames - part.page.join));
        let join = (self.after.len() / 2).min(s.len() / 2);
        for (i, (v, before)) in s.iter_mut().zip(&self.after).take(2 * join).enumerate() {
            let k = ((i / 2) as f64 + 0.5) / join as f64;
            *v = (*v as f64 * k + *before as f64 * (1.0 - k)) as f32;
        }
        self.after = after;
        self.open_ahead(studio);
        Got::Sound(s)
    }
}
