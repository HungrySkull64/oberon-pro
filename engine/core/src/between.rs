//! Draws the pictures between two frames of a video, so that slow motion is smooth instead of
//! showing each frame several times.
//!
//! - `gray`: a picture in gray at several sizes, to compare
//! - `patches`: roughly where each small part of a picture went
//! - `refine`: the same for every pixel, exact and even
//! - `flow`: both together, from the smallest size to the largest
//! - `halfway`: what moves where at a moment between the two
//! - `canvas`: the pixels of a frame
//! - `draw`: the picture at that moment
//! - `quick` and `wide`: what makes all this quicker on processors that can do more at once

mod canvas;
mod draw;
mod flow;
mod gray;
mod halfway;
mod patches;
mod quick;
mod refine;
#[cfg(target_arch = "x86_64")]
mod wide;

use canvas::Canvas;
use flow::Flow;
use gray::Gray;
use halfway::{Halfway, Sure};
use std::thread;

/// The longest side of the pictures in which movement is looked for. Larger ones take longer
/// and are no better. In smaller ones, small things that move fast get lost.
const LONGEST: usize = 320;
const LONGEST_FINE: usize = 480;
/// Pictures of different shots stay this different (of 255) even with everything moved to
/// where it seems to have gone, and differ this much to start with.
const CUT_LEFT: f32 = 14.0;
const CUT_LEAST: f32 = 18.0;

/// Pixels as FFmpeg hands them over: RGBA of 8 bits, or `deep` of 16.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shape {
    pub width: usize,
    pub height: usize,
    pub deep: bool,
    /// Take more care, for export.
    pub fine: bool,
}

/// A frame, made ready to be compared with the ones beside it.
pub struct Seen {
    gray: Gray,
    /// The part of the frame that has a picture: there may be see-through bars around it.
    place: Place,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Place {
    left: usize,
    top: usize,
    width: usize,
    height: usize,
}

impl Seen {
    pub fn new(shape: Shape, pixels: &[u8]) -> Seen {
        let canvas = Canvas::new(shape, pixels);
        let place = canvas.place();
        let longest = if shape.fine { LONGEST_FINE } else { LONGEST };
        let k = place.width.max(place.height).div_ceil(longest).max(1);
        Seen { gray: Gray::new(&canvas, place, k), place }
    }
}

/// How everything moves from one frame to the next.
pub struct Moves {
    place: Place,
    /// Pixels of the frame to one of the flows.
    k: usize,
    there: Flow,
    back: Flow,
    sure: Sure,
}

impl Moves {
    /// None if there is nothing to go by: another shot starts, or a picture has no size.
    pub fn between(a: &Seen, b: &Seen) -> Option<Moves> {
        if a.place != b.place || !a.gray.is_large_enough() {
            return None;
        }
        let (there, back) = thread::scope(|s| {
            let back = s.spawn(|| flow::flow(&b.gray, &a.gray));
            let there = flow::flow(&a.gray, &b.gray);
            Some((there, back.join().ok()?))
        })?;
        let is_cut = a.gray.differs(&b.gray) > CUT_LEAST && there.left(&a.gray, &b.gray) > CUT_LEFT;
        (!is_cut).then(|| Moves { place: a.place, k: a.gray.k, sure: Sure::new(&there, &back), there, back })
    }

    /// Draws the picture `at` of the way (0 to 1) from frame `a` to frame `b` into `out`.
    pub fn draw(&self, shape: Shape, a: &[u8], b: &[u8], at: f32, out: &mut [u8]) {
        let halfway = Halfway::new(&self.there, &self.back, &self.sure, at);
        draw::draw(shape, (self.place, self.k), (a, b), &halfway, out);
    }
}
