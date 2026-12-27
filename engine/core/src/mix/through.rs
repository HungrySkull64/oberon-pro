//! Sound with effects on, in step with the timeline. Some effects need to hear a little ahead,
//! so their sound comes out late: the empty start is left out.

use super::pages::Effects;
use super::source::Studio;
use crate::sound::chain::Chain;

#[derive(Clone, Default)]
pub struct Through {
    chain: Chain,
    delay: usize, // of the effects, last time
    skip: i64,    // sample frames still to leave out, or below 0 to put in
}

impl Through {
    /// Sound with a page's effects on. What comes out can be shorter or longer.
    pub fn run(&mut self, mut s: Vec<f32>, effects: &Effects, studio: &mut Studio) -> Vec<f32> {
        // Turning an effect on or off while it plays moves the sound by its delay.
        self.skip += effects.delay as i64 - self.delay as i64;
        self.delay = effects.delay;
        for step in &effects.steps {
            if !self.chain.run(&mut s, step) {
                studio.trouble = Some(format!("The engine has no sound effect \"{}\"", step.kind));
            }
        }
        if self.skip < 0 {
            let silence = 2 * self.skip.unsigned_abs() as usize;
            s.splice(0..0, std::iter::repeat_n(0.0, silence));
            self.skip = 0;
        } else {
            let gone = (self.skip as usize).min(s.len() / 2);
            s.drain(..2 * gone);
            self.skip -= gone as i64;
        }
        s
    }
}
