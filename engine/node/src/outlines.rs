//! The outlines of a followed subject, for JavaScript. They run where they are called. A
//! project can be damaged, so a panic here is an error there and not the end of the app.

use napi::bindgen_prelude::*;
use napi_derive::napi;
use oberon_core::outlines;

/// The levels of all outlines in a squeezed part, one outline after another, or null if it
/// is damaged.
#[napi(catch_unwind)]
pub fn read_outlines(part: Uint8Array) -> Option<Uint8Array> {
    outlines::read(&part).map(Into::into)
}

/// A squeezed part with new outlines: their places in it, and their levels one after
/// another. `old` is the part they go in, if any, which has outlines from `from` to `to`.
#[napi(catch_unwind)]
pub fn write_outlines(old: Option<Uint8Array>, from: u32, to: u32, places: Vec<u32>, levels: Uint8Array) -> Uint8Array {
    let new: Vec<(usize, &[u8])> = places
        .iter()
        .map(|i| *i as usize)
        .zip(levels.as_chunks::<{ outlines::LEVELS }>().0.iter().map(|l| &l[..]))
        .collect();
    outlines::write(old.as_deref(), from as usize..to as usize, &new).into()
}

/// Where the subject is in `count` frames, the first of them `skip` frames into the first of
/// these squeezed parts: seven numbers for each (`Place`). Empty if it was never seen.
#[napi(catch_unwind)]
pub fn subject_path(parts: Vec<Uint8Array>, skip: u32, count: u32) -> Float64Array {
    let parts: Vec<&[u8]> = parts.iter().map(|p| &p[..]).collect();
    outlines::path(&parts, skip as usize, count as usize).concat().into()
}
