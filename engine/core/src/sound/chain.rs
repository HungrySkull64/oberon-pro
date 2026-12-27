//! The effects on one sound, alive from piece to piece. A copy of a chain is the way back to
//! the moment it was made.

use super::{new_effect, At, Effect, Values, RATE};

/// An effect that can be copied with all it remembers.
pub trait Copied: Effect + Send {
    fn copy(&self) -> Box<dyn Copied>;
}

impl<T: Effect + Clone + Send + 'static> Copied for T {
    fn copy(&self) -> Box<dyn Copied> {
        Box::new(self.clone())
    }
}

impl Clone for Box<dyn Copied> {
    fn clone(&self) -> Self {
        (**self).copy()
    }
}

/// One effect to be put on a piece of sound.
pub struct Step {
    /// Which of a clip's effects it is. The same one goes on where it was.
    pub id: i64,
    pub kind: String,
    pub values: Values,
    /// Where the sound that it gets starts in the clip's media, in seconds.
    pub t: f64,
    /// Sample frames that each set of values is for; 0 when there is only one.
    pub block: usize,
    /// Where in the recording it is from, for an effect that asks.
    pub places: Vec<f64>,
}

#[derive(Clone)]
struct Link {
    id: i64,
    kind: String,
    effect: Box<dyn Copied>,
}

#[derive(Clone, Default)]
pub struct Chain {
    links: Vec<Link>,
}

impl Chain {
    /// Puts an effect on `s`, stereo sound that follows the piece before. False if there is
    /// no such effect.
    pub fn run(&mut self, s: &mut [f32], step: &Step) -> bool {
        let Some(effect) = self.effect(step) else { return false };
        let frames = s.len() / 2;
        let block = if step.block == 0 { frames.max(1) } else { step.block };
        for (i, part) in s.chunks_mut(2 * block).enumerate() {
            let first = i * block;
            let at = At { t: step.t + first as f64 / RATE, places: &step.places, first };
            effect.run(part, &step.values.at(i), &at);
        }
        true
    }

    /// Bytes its effects remember, about.
    pub fn weight(&self) -> usize {
        self.links.iter().map(|l| l.effect.weight()).sum()
    }

    /// The effect a step is about: the one from the piece before, or a new one.
    fn effect(&mut self, step: &Step) -> Option<&mut Box<dyn Copied>> {
        let known = self.links.iter().position(|l| l.id == step.id && l.kind == step.kind);
        let i = match known {
            Some(i) => i,
            None => {
                let effect = new_effect(&step.kind)?;
                self.links.push(Link { id: step.id, kind: step.kind.clone(), effect });
                self.links.len() - 1
            }
        };
        Some(&mut self.links[i].effect)
    }
}
