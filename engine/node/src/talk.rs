//! Who is talking when, for JavaScript. It runs where it is called.

use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::talk::{self, Layer, Read, Role};

#[napi(object)]
pub struct JsTalkLayer {
    /// How loud it is, `per_second` times a second.
    pub peaks: Float32Array,
    /// Where it lies, in seconds.
    pub from: f64,
    pub to: f64,
    /// How many words are heard in it, if known.
    pub words: Option<u32>,
    pub pictured: bool,
}

#[napi(object)]
pub struct JsTalkRead {
    /// 'talk', 'copy', 'music', 'sound' or 'idle' (src/app/touchup/stack.js).
    pub role: String,
    pub loud: f64,
    /// From, to, from, to… when its own person talks.
    pub turns: Float64Array,
}

#[napi(object)]
pub struct JsTalk {
    pub layers: Vec<JsTalkRead>,
    pub loudest: Float32Array,
    /// From, to, from, to… when anything but music is heard.
    pub heard: Float64Array,
}

fn told(l: Read) -> JsTalkRead {
    let role = match l.role {
        Role::Talk => "talk",
        Role::Copy => "copy",
        Role::Music => "music",
        Role::Sound => "sound",
        Role::Idle => "idle",
    };
    JsTalkRead { role: role.into(), loud: l.loud, turns: l.turns.concat().into() }
}

fn layer(l: &JsTalkLayer) -> Layer<'_> {
    Layer { peaks: &l.peaks, from: l.from, to: l.to, words: l.words.map(|n| n as usize), pictured: l.pictured }
}

/// What each of these recordings is, and who talks when.
#[napi(catch_unwind)]
pub fn read_talk(layers: Vec<JsTalkLayer>, per_second: f64) -> JsTalk {
    let all: Vec<Layer> = layers.iter().map(layer).collect();
    let talk = talk::read(&all, per_second);
    JsTalk {
        layers: talk.layers.into_iter().map(told).collect(),
        loudest: talk.loudest.into(),
        heard: talk.heard.concat().into(),
    }
}

/// Stretches with sound in them between two times: from, to, from, to… Gaps shorter than
/// `join` seconds don't split one.
#[napi(catch_unwind)]
pub fn loud_runs(peaks: Float32Array, per_second: f64, from: f64, to: f64, join: f64) -> Float64Array {
    talk::loud_runs(&peaks, per_second, from, to, join).concat().into()
}
