//! The mixer's thread, for JavaScript: see engine/core/src/mix/. What is ordered is worked out
//! in src/app/mixer/.

use crate::sound::JsStep;
use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::mix::desk::Piece;
use oberon_core::mix::mixer::{Mixer, Numbered, Order};
use oberon_core::mix::pages::{
    BackPage, Bend, Duck, Echo, Effects, EndPage, MixPage, NewVoice, Opening, Reading, StripLevel, StripPage, Sweep,
    VoicePage,
};

#[napi(object)]
pub struct JsEffects {
    pub steps: Vec<JsStep>,
    pub delay: u32,
}

/// A file from a time on, or `edit`, the stream of a placed sequence, for so many `frames`.
#[napi(object)]
pub struct JsOpening {
    pub path: Option<String>,
    pub start: Option<f64>,
    pub edit: Option<u32>,
    pub frames: Option<u32>,
}

#[napi(object)]
pub struct JsNewVoice {
    pub stream: u32,
    /// Missing for a clip that plays backwards, which has pages in `backs`.
    pub opening: Option<JsOpening>,
    pub bend: Option<JsBend>,
    pub endless: bool,
    pub at: i64,
    pub end: i64,
}

#[napi(object)]
pub struct JsBend {
    pub first: i64,
    pub next: i64,
}

#[napi(object)]
pub struct JsBackPage {
    pub stream: u32,
    pub number: u32,
    pub opening: JsOpening,
    pub lead: u32,
    pub frames: u32,
    pub join: u32,
    pub is_last: bool,
}

#[napi(object)]
pub struct JsCut {
    pub first: u32,
    pub gains: Vec<f64>,
}

#[napi(object)]
pub struct JsSweep {
    pub side: u32,
    pub is_high_pass: bool,
    pub into: u32,
    pub hz: Float64Array,
    pub much: Float64Array,
}

#[napi(object)]
pub struct JsEcho {
    pub cut: f64,
    pub back: u32,
}

#[napi(object)]
pub struct JsVoicePage {
    pub stream: u32,
    pub number: u32,
    pub effects: JsEffects,
    pub goals: Vec<i64>,
    pub cuts: Vec<JsCut>,
    pub sweeps: Vec<JsSweep>,
    pub echo: Option<JsEcho>,
    pub fades: Option<Float64Array>,
}

#[napi(object)]
pub struct JsStripPage {
    pub stream: u32,
    pub number: u32,
    pub opens: Vec<JsNewVoice>,
    pub effects: JsEffects,
}

#[napi(object)]
pub struct JsDuck {
    pub under: u32,
    pub by: f64,
    pub back: f64,
}

#[napi(object)]
pub struct JsStripLevel {
    pub stream: u32,
    pub left: f64,
    pub right: f64,
    pub duck: Option<JsDuck>,
}

#[napi(object)]
pub struct JsMixPage {
    pub stream: u32,
    pub number: u32,
    pub strips: Vec<JsStripLevel>,
    pub effects: JsEffects,
    pub has_meters: bool,
}

#[napi(object)]
pub struct JsEndPage {
    pub stream: u32,
    pub number: u32,
    pub volume: f64,
    pub is_mono: bool,
}

#[napi(object)]
pub struct JsOrder {
    pub ends: Vec<JsEndPage>,
    pub mixes: Vec<JsMixPage>,
    pub strips: Vec<JsStripPage>,
    pub voices: Vec<JsVoicePage>,
    pub backs: Vec<JsBackPage>,
}

impl From<JsEffects> for Effects {
    fn from(x: JsEffects) -> Self {
        Effects { steps: x.steps.into_iter().map(Into::into).collect(), delay: x.delay as usize }
    }
}

impl From<JsOpening> for Opening {
    fn from(x: JsOpening) -> Self {
        match x.edit {
            Some(stream) => Opening::Edit { stream, frames: x.frames.unwrap_or(0) as usize },
            None => Opening::File { path: x.path.unwrap_or_default(), start: x.start.unwrap_or(0.0) },
        }
    }
}

impl From<JsNewVoice> for NewVoice {
    fn from(x: JsNewVoice) -> Self {
        NewVoice {
            stream: x.stream,
            reading: x.opening.map_or(Reading::Backwards, |opening| Reading::Forwards(opening.into())),
            bend: x.bend.map(|b| Bend { first: b.first, next: b.next }),
            endless: x.endless,
            at: x.at,
            end: x.end,
        }
    }
}

impl From<JsStripLevel> for StripLevel {
    fn from(x: JsStripLevel) -> Self {
        let duck = x.duck.map(|d| Duck { under: d.under, by: d.by, back: d.back });
        StripLevel { stream: x.stream, left: x.left, right: x.right, duck }
    }
}

impl From<JsSweep> for Sweep {
    fn from(x: JsSweep) -> Self {
        Sweep {
            side: x.side as usize,
            is_high_pass: x.is_high_pass,
            into: x.into as usize,
            hz: x.hz.to_vec(),
            much: x.much.to_vec(),
        }
    }
}

impl From<JsVoicePage> for Numbered<VoicePage> {
    fn from(x: JsVoicePage) -> Self {
        let page = VoicePage {
            effects: x.effects.into(),
            goals: x.goals,
            cuts: x.cuts.into_iter().map(|cut| (cut.first as usize, cut.gains)).collect(),
            sweeps: x.sweeps.into_iter().map(Into::into).collect(),
            echo: x.echo.map(|e| Echo { cut: e.cut, back: e.back as usize }),
            fades: x.fades.map(|fades| fades.to_vec()).unwrap_or_default(),
        };
        numbered(x.stream, x.number, page)
    }
}

impl From<JsBackPage> for Numbered<BackPage> {
    fn from(x: JsBackPage) -> Self {
        let page = BackPage {
            opening: x.opening.into(),
            lead: x.lead as usize,
            frames: x.frames as usize,
            join: x.join as usize,
            is_last: x.is_last,
        };
        numbered(x.stream, x.number, page)
    }
}

impl From<JsStripPage> for Numbered<StripPage> {
    fn from(x: JsStripPage) -> Self {
        let opens = x.opens.into_iter().map(Into::into).collect();
        numbered(x.stream, x.number, StripPage { opens, effects: x.effects.into() })
    }
}

impl From<JsMixPage> for Numbered<MixPage> {
    fn from(x: JsMixPage) -> Self {
        let strips = x.strips.into_iter().map(Into::into).collect();
        numbered(x.stream, x.number, MixPage { strips, effects: x.effects.into(), has_meters: x.has_meters })
    }
}

impl From<JsEndPage> for Numbered<EndPage> {
    fn from(x: JsEndPage) -> Self {
        numbered(x.stream, x.number, EndPage { volume: x.volume, is_mono: x.is_mono })
    }
}

fn numbered<T>(stream: u32, number: u32, page: T) -> Numbered<T> {
    Numbered { stream, number: number as usize, page }
}

fn all<A, B: From<A>>(list: Vec<A>) -> Vec<B> {
    list.into_iter().map(Into::into).collect()
}

/// How loud a page of a stream was: the peaks of left and right by turns.
#[napi(object)]
pub struct JsPeaks {
    pub stream: u32,
    pub page: u32,
    pub peaks: Float32Array,
}

#[napi(object)]
pub struct JsPiece {
    pub sound: Float32Array,
    pub meters: Vec<JsPeaks>,
    /// The power of each tenth of a second of the whole mix that is complete, the first of which
    /// began `waiting` sample frames before this piece.
    pub powers: Float64Array,
    pub waiting: u32,
    /// Something in it is silent that shouldn't be: why.
    pub trouble: Option<String>,
}

impl From<Piece> for JsPiece {
    fn from(x: Piece) -> Self {
        let meters =
            x.meters.into_iter().map(|m| JsPeaks { stream: m.stream, page: m.page as u32, peaks: m.peaks.into() });
        JsPiece {
            sound: x.sound.into(),
            meters: meters.collect(),
            powers: x.powers.into(),
            waiting: x.waiting as u32,
            trouble: x.trouble,
        }
    }
}

#[napi]
pub struct SoundMixer {
    /// None once it is stopped.
    inner: Option<Mixer>,
}

#[napi]
impl SoundMixer {
    /// `keep`: how many pieces it can go back.
    #[napi(constructor, catch_unwind)]
    pub fn new(ffmpeg: String, keep: u32) -> Result<Self> {
        let mixer = Mixer::new(&ffmpeg, keep as usize).map_err(|e| Error::from_reason(e.to_string()))?;
        Ok(SoundMixer { inner: Some(mixer) })
    }

    #[napi(catch_unwind)]
    pub fn order(&self, x: JsOrder) {
        if let Some(mixer) = &self.inner {
            mixer.order(Order {
                ends: all(x.ends),
                mixes: all(x.mixes),
                strips: all(x.strips),
                voices: all(x.voices),
                backs: all(x.backs),
            });
        }
    }

    /// The next piece, or null if it isn't made yet.
    #[napi(catch_unwind)]
    pub fn take(&self) -> Result<Option<JsPiece>> {
        let Some(mixer) = &self.inner else { return Ok(None) };
        mixer.take().map(|piece| piece.map(Into::into)).map_err(Error::from_reason)
    }

    #[napi(catch_unwind)]
    pub fn back(&mut self, number: u32) {
        if let Some(mixer) = &mut self.inner {
            mixer.back(number as usize);
        }
    }

    #[napi(catch_unwind)]
    pub fn hurry(&self, on: bool) {
        if let Some(mixer) = &self.inner {
            mixer.hurry(on);
        }
    }

    /// The stream of the clip whose file it had to wait for last.
    #[napi(catch_unwind)]
    pub fn waiting_for(&self) -> Option<u32> {
        self.inner.as_ref()?.waiting_for()
    }

    /// Ends its thread and closes all files.
    #[napi(catch_unwind)]
    pub fn stop(&mut self) {
        self.inner = None;
    }
}
