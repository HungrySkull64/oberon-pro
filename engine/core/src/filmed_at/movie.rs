//! The place in MP4 and MOV files. Such a file is boxes in boxes: 4 bytes of length, 4
//! letters, and what is in it. The place can be in a box of its own, in a list of names and
//! values, or in a track that has it for every second.

use super::bytes::{damaged, eight, letters, Order, Work};
use super::text::wipe_text;
use super::Place;
use regex::bytes::Regex;
use std::io::Result;
use std::ops::Range;
use std::sync::LazyLock;

const TOP: [&[u8]; 7] = [b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip", b"pnot"];
/// Boxes of a file that can say where, besides its pictures.
const LISTS: [&[u8]; 4] = [b"moov", b"meta", b"uuid", b"udta"];
const HOLDERS: [&[u8]; 6] = [b"moov", b"trak", b"udta", b"mdia", b"minf", b"stbl"];
/// The last is GoPro's.
const PLACES: [&[u8]; 3] = [b"\xa9xyz", b"loci", b"GPMF"];
/// Kinds of track with no place in them. In text there can be one: drones write it there.
const HARMLESS: [&[u8]; 6] = [b"vide", b"soun", b"tmcd", b"clcp", b"auxv", b"hint"];
const TEXTS: [&[u8]; 3] = [b"text", b"sbtl", b"subt"];

static PLACE_NAME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i-u)location|gps|latitude|longitude|\.xyz").expect("a fixed pattern"));

/// Bytes of the list of what is in the file.
const LONGEST_LIST: u64 = 512 << 20;
/// Bytes of one piece of a text track.
const LONGEST_WORDS: u64 = 16 << 20;
/// Boxes in boxes; real files have some seven.
const DEEPEST: usize = 32;
/// What looking at one box or piece counts for (`Work`).
const LOOK: usize = 1024;

pub fn is_movie(head: &[u8]) -> bool {
    TOP.contains(&letters(head, 4))
}

/// Where a box starts, and where what is in it does and ends.
#[derive(Clone)]
struct Box {
    kind: [u8; 4],
    at: u64,
    from: u64,
    to: u64,
}

impl Box {
    fn is(&self, kinds: &[&[u8]]) -> bool {
        kinds.contains(&&self.kind[..])
    }

    /// What is in it, for a box in memory.
    fn inside(&self) -> Range<usize> {
        self.from as usize..self.to as usize
    }

    /// The box at `at`, given what is there. None if it isn't one: some end their lists with
    /// zeros.
    fn read(head: &[u8], at: u64, end: u64) -> Option<Box> {
        let kind = *head.get(4..)?.first_chunk()?;
        let (size, from) = match Order::Big.four(head, 0).ok()? as u64 {
            1 => (eight(head, 8).ok()?, at + 16),
            0 => (end - at, at + 8),
            size => (size, at + 8),
        };
        let to = at.checked_add(size).filter(|to| *to >= from && *to <= end)?;
        Some(Box { kind, at, from, to })
    }
}

/// The boxes one after another in a part of `b`.
fn boxes(b: &[u8], part: Range<usize>) -> impl Iterator<Item = Box> + '_ {
    let end = part.end.min(b.len());
    let mut at = part.start;
    std::iter::from_fn(move || {
        let head = b.get(at..end).filter(|rest| rest.len() >= 8)?;
        let found = Box::read(&head[..head.len().min(16)], at as u64, end as u64)?;
        at = found.to as usize;
        Some(found)
    })
}

/// `place`: a file, or the part of a photo that is a video.
pub fn wipe_movie(place: &mut dyn Place, work: &mut Work) -> Result<()> {
    let end = place.size();
    let mut at = 0;
    while end - at >= 8 {
        work.take(LOOK)?;
        let Some(found) = Box::read(&place.read(at, 16)?, at, end) else {
            break;
        };
        at = found.to;
        if found.is(&LISTS) {
            wipe_list(place, &found, work)?;
        }
    }
    Ok(())
}

fn wipe_list(place: &mut dyn Place, list: &Box, work: &mut Work) -> Result<()> {
    let bytes = list.to - list.at;
    if bytes > LONGEST_LIST {
        return Err(damaged("the list of what is in this file is too long"));
    }
    work.take(bytes as usize)?;
    let mut b = place.read(list.at, bytes)?;
    let whole = 0..b.len();
    if list.is(&[b"moov"]) {
        wipe_tracks(&b, place, work)?;
    }
    wipe_in(&mut b, whole, 0, work)?;
    if list.is(&[b"meta"]) {
        wipe_text(&mut b, work)?;
    }
    place.write(list.at, &b)
}

/// The box is still there, as one that everything skips.
fn wipe_box(b: &mut [u8], found: &Box) {
    let kind = found.at as usize + 4;
    b[kind..kind + 4].copy_from_slice(b"free");
    b[found.inside()].fill(0);
}

fn wipe_in(b: &mut [u8], part: Range<usize>, depth: usize, work: &mut Work) -> Result<()> {
    if depth > DEEPEST {
        return Err(damaged("its boxes lie too deep"));
    }
    work.take(part.len())?;
    let inside: Vec<Box> = boxes(b, part).collect();
    for found in inside {
        if found.is(&PLACES) {
            wipe_box(b, &found);
        } else if found.is(&[b"meta"]) {
            wipe_named(b, &found, depth, work)?;
        } else if found.is(&[b"XMP_", b"uuid"]) {
            wipe_text(&mut b[found.inside()], work)?;
        } else if found.is(&HOLDERS) {
            wipe_in(b, found.inside(), depth + 1, work)?;
        }
    }
    Ok(())
}

/// A list of names (keys) and one of values (ilst), which go by the place of the name.
fn wipe_named(b: &mut [u8], meta: &Box, depth: usize, work: &mut Work) -> Result<()> {
    let Range { start, end } = meta.inside();
    // In MOV files the boxes start right away, in MP4 files after four more bytes.
    let start = if letters(b, start + 4) == b"hdlr" { start } else { start + 4 };
    let parts: Vec<Box> = boxes(b, start..end).collect();
    let part = |kind: &[u8]| parts.iter().find(|x| x.is(&[kind])).cloned();
    let Some(values) = part(b"ilst") else {
        return Ok(());
    };
    wipe_in(b, values.inside(), depth + 1, work)?;
    let Some(keys) = part(b"keys") else {
        return Ok(());
    };
    let Range { start, end } = keys.inside();
    let says: Vec<bool> = boxes(b, start + 8..end).map(|k| PLACE_NAME.is_match(&b[k.inside()])).collect();
    let values: Vec<Box> = boxes(b, values.inside()).collect();
    for value in values {
        let number = Order::Big.four(b, value.at as usize + 4)?;
        if number.checked_sub(1).and_then(|i| says.get(i)) == Some(&true) {
            wipe_box(b, &value);
        }
    }
    Ok(())
}

// ---------- Tracks ----------

/// The box in `part` that this way leads to.
fn find(b: &[u8], part: Range<usize>, way: &[&[u8]]) -> Option<Box> {
    let (kind, rest) = way.split_first()?;
    let found = boxes(b, part).find(|x| x.is(&[kind]))?;
    if rest.is_empty() {
        Some(found)
    } else {
        find(b, found.inside(), rest)
    }
}

fn wipe_tracks(b: &[u8], place: &mut dyn Place, work: &mut Work) -> Result<()> {
    let Some(moov) = boxes(b, 0..b.len()).next() else {
        return Ok(());
    };
    for trak in boxes(b, moov.inside()).filter(|x| x.is(&[b"trak"])) {
        let Some(about) = find(b, trak.inside(), &[b"mdia", b"hdlr"]) else {
            continue;
        };
        let kind = letters(&b[about.inside()], 8);
        if tells_place(kind, b, &trak, place, work)? {
            each_piece(b, &trak, place.size(), work, |at, bytes| {
                wipe_piece(place, at, bytes)?;
                Ok(false)
            })?;
        }
    }
    Ok(())
}

fn wipe_piece(place: &mut dyn Place, at: u64, bytes: u64) -> Result<()> {
    let zeros = [0; 65536];
    let mut done = 0;
    while done < bytes {
        let n = (bytes - done).min(zeros.len() as u64);
        place.write(at + done, &zeros[..n as usize])?;
        done += n;
    }
    Ok(())
}

fn tells_place(kind: &[u8], b: &[u8], trak: &Box, place: &mut dyn Place, work: &mut Work) -> Result<bool> {
    if HARMLESS.contains(&kind) {
        return Ok(false);
    }
    // iPhones say what is in such a track: faces, for one, or the place.
    if let Some(about) = find(b, trak.inside(), &[b"mdia", b"minf", b"stbl", b"stsd"]) {
        let about = &b[about.inside()];
        if letters(about, 12) == b"mebx" {
            return Ok(PLACE_NAME.is_match(about));
        }
    }
    if !TEXTS.contains(&kind) {
        return Ok(true);
    }
    each_piece(b, trak, place.size(), work, |at, bytes| {
        if bytes > LONGEST_WORDS {
            return Err(damaged("these words are too long"));
        }
        Ok(PLACE_NAME.is_match(&place.read(at, bytes)?))
    })
}

/// Goes through the pieces of a track in a file of `size` bytes, until `see(at, bytes)` says
/// true.
fn each_piece(
    b: &[u8],
    trak: &Box,
    size: u64,
    work: &mut Work,
    mut see: impl FnMut(u64, u64) -> Result<bool>,
) -> Result<bool> {
    let missing = || damaged("this track has no list of its pieces");
    let table = find(b, trak.inside(), &[b"mdia", b"minf", b"stbl"]).ok_or_else(missing)?;
    let part = |kind: &[u8]| find(b, table.inside(), &[kind]).map(|x| &b[x.inside()]);
    let (sizes, chunks) = (part(b"stsz").ok_or_else(missing)?, part(b"stsc").ok_or_else(missing)?);
    let near = part(b"stco");
    let starts = near.or_else(|| part(b"co64")).ok_or_else(missing)?;
    let four = |b: &[u8], at: usize| Order::Big.four(b, at);
    let start_of = |i: usize| match near {
        Some(near) => four(near, 8 + 4 * i).map(|v| v as u64),
        None => eight(starts, 8 + 8 * i),
    };
    // Each entry: the first chunk it is about (from 1), and how many pieces are in each.
    let entry = |i: usize, field: usize| four(chunks, 8 + 12 * i + 4 * field);
    let (same, count, entries) = (four(sizes, 4)?, four(sizes, 8)?, four(chunks, 4)?);
    let (mut i, mut e) = (0, 0);
    for chunk in 0..four(starts, 4)? {
        if i >= count {
            break;
        }
        while e + 1 < entries && entry(e + 1, 0)? <= chunk + 1 {
            e += 1;
        }
        let mut at = start_of(chunk)?;
        for _ in 0..entry(e, 1)?.min(count - i) {
            let bytes = if same > 0 { same } else { four(sizes, 12 + 4 * i)? };
            work.take(LOOK + bytes)?;
            let end = at.checked_add(bytes as u64).filter(|end| *end <= size);
            let end = end.ok_or_else(|| damaged("this track goes on after the end of the file"))?;
            if see(at, bytes as u64)? {
                return Ok(true);
            }
            at = end;
            i += 1;
        }
    }
    Ok(false)
}
