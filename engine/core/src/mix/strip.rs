//! One track of the mix: its clips added up, and through its effects.

use super::pages::{Pages, StripPage};
use super::source::Studio;
use super::through::Through;
use super::voice::Voice;
use super::PAGE;

#[derive(Clone)]
pub struct Strip {
    pages: Pages<StripPage>,
    /// Pages whose clips were opened, and those that were added up.
    opened: usize,
    read: usize,
    voices: Vec<Voice>,
    through: Through,
    /// Sound that is ready to be mixed.
    kept: Vec<f32>,
}

impl Strip {
    pub fn new(stream: u32) -> Strip {
        Strip {
            pages: Pages::new(stream),
            opened: 0,
            read: 0,
            voices: Vec::new(),
            through: Through::default(),
            kept: Vec::new(),
        }
    }

    pub fn stream(&self) -> u32 {
        self.pages.stream()
    }

    /// Reads on until there is a page of sound. False: not yet.
    pub fn fill(&mut self, studio: &mut Studio, hurry: &mut bool) -> bool {
        self.pages.collect(&mut studio.inbox.strips);
        while self.kept.len() < 2 * PAGE {
            let page = self.pages.at(self.read);
            let Some(page) = studio.expect(page, "a track") else {
                self.kept.resize(2 * PAGE, 0.0);
                return true;
            };
            if self.opened == self.read {
                self.voices.extend(page.opens.iter().map(|new| Voice::new(new, studio)));
                self.opened += 1;
            }
            let from = (self.read * PAGE) as i64;
            let until = from + PAGE as i64;
            // All of them are asked, so that they decode side by side.
            let not_yet = self.voices.iter_mut().filter_map(|v| (!v.fill(until, studio, hurry)).then_some(())).count();
            if not_yet > 0 {
                return false;
            }
            let mut s = vec![0.0; 2 * PAGE];
            self.voices.iter_mut().for_each(|v| v.add_to(&mut s, from));
            studio.inbox.over.extend(self.voices.iter().filter(|v| v.is_done()).map(Voice::stream));
            self.voices.retain(|v| !v.is_done());
            self.kept.extend(self.through.run(s, &page.effects, studio));
            self.read += 1;
            self.pages.forget_before(self.read);
        }
        true
    }

    /// The page of sound it was filled with.
    pub fn take(&mut self) -> Vec<f32> {
        self.kept.drain(..2 * PAGE).collect()
    }
}
