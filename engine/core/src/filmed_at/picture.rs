//! The place in photos: JPEG, PNG and WebP. The camera's notes (EXIF) are a list that names
//! another list with the place; a description as text (XMP) can have it too.

use super::bytes::{damaged, letters, Order, Work};
use super::movie::{is_movie, wipe_movie};
use super::text::wipe_text;
use super::Place;
use std::io::Result;

const JPEG: &[u8] = b"\xff\xd8";
const PNG: &[u8] = b"\x89PNG";
const NOTES: &[u8] = b"Exif\0\0";
const XMP: [&[u8]; 2] = [b"http://ns.adobe.com/x", b"<x:xmpmeta"];
const XMP_END: &[u8] = b"</x:xmpmeta>";
/// Bytes of a description that has no end.
const XMP_OPEN: usize = 65536;
const GPS_LIST: usize = 0x8825;
/// Bytes of each kind of value in the notes.
const BYTES: [usize; 13] = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
/// Bytes of an entry in a list.
const ENTRY: usize = 12;

const fn is_webp(b: &[u8]) -> bool {
    matches!(b, [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..])
}

pub fn is_picture(head: &[u8]) -> bool {
    head.starts_with(JPEG) || head.starts_with(PNG) || is_webp(head)
}

/// Wipes it in the bytes of a photo; true if there was any.
pub fn wipe_picture(b: &mut [u8], work: &mut Work) -> Result<bool> {
    if b.starts_with(PNG) {
        wipe_png(b, work)
    } else if is_webp(b) {
        wipe_webp(b, work)
    } else {
        wipe_jpeg(b, work)
    }
}

/// Wipes the list with the place in a camera's notes, which start with "II" or "MM" for the
/// order of their bytes. True if there was one.
fn wipe_notes(b: &mut [u8], work: &mut Work) -> Result<bool> {
    let order = match letters(b, 0) {
        b"II*\0" => Order::Little,
        b"MM\0*" => Order::Big,
        _ => return Ok(false),
    };
    let first = order.four(b, 4)?;
    let count = order.two(b, first)?;
    work.take(count * ENTRY)?;
    let mut found = None;
    for at in (0..count).map(|i| first + 2 + ENTRY * i) {
        if order.two(b, at)? == GPS_LIST {
            found = Some(at);
            break;
        }
    }
    let Some(found) = found else {
        return Ok(false);
    };
    let list = order.four(b, found + 8)?;
    let end = list + 2 + ENTRY * order.two(b, list)?;
    for at in (list + 2..end).step_by(ENTRY) {
        let kind = BYTES.get(order.two(b, at + 2)?).copied().unwrap_or(1);
        let bytes = kind.max(1) * order.four(b, at + 4)?;
        if bytes > 4 {
            let from = order.four(b, at + 8)?;
            let to = b.len().min(from + bytes);
            // One that lies outside the notes isn't there to be told.
            wipe(Some(b.get_mut(from..to).unwrap_or_default()), work)?;
        }
    }
    wipe(b.get_mut(list..end), work)?;
    Ok(true)
}

fn wipe(part: Option<&mut [u8]>, work: &mut Work) -> Result<()> {
    let part = part.ok_or_else(|| damaged("the notes go on after their end"))?;
    work.take(part.len())?;
    part.fill(0);
    Ok(())
}

/// The next place from `at` on where `text` is.
fn next(b: &[u8], text: &[u8], at: usize) -> Option<usize> {
    memchr::memmem::find(b.get(at..)?, text).map(|n| at + n)
}

/// A JPEG can have more pictures behind it, each with its own notes, and some phones put a
/// short video there.
fn wipe_jpeg(b: &mut [u8], work: &mut Work) -> Result<bool> {
    let mut any = false;
    let mut from = 0;
    while let Some(at) = next(b, NOTES, from) {
        any |= wipe_notes(&mut b[at + NOTES.len()..], work)?;
        from = at + 1;
    }
    for start in XMP {
        any |= wipe_descriptions(b, start, work)?;
    }
    from = 0;
    while let Some(at) = next(b, b"ftyp", from) {
        from = at + 1;
        if at >= 4 && is_movie(&b[at - 4..]) {
            wipe_movie(&mut InMemory(&mut b[at - 4..]), work)?;
            any = true;
        }
    }
    Ok(any)
}

fn wipe_descriptions(b: &mut [u8], start: &[u8], work: &mut Work) -> Result<bool> {
    let mut any = false;
    let mut end = next(b, XMP_END, 0);
    let mut from = 0;
    while let Some(at) = next(b, start, from) {
        if end.is_some_and(|e| e < at) {
            end = next(b, XMP_END, at);
        }
        let to = end.unwrap_or(b.len().min(at + XMP_OPEN));
        any |= wipe_text(&mut b[at..to], work)?;
        from = at + 1;
    }
    Ok(any)
}

/// A video inside a photo.
pub struct InMemory<'a>(pub &'a mut [u8]);

impl Place for InMemory<'_> {
    fn size(&self) -> u64 {
        self.0.len() as u64
    }

    fn read(&mut self, at: u64, n: u64) -> Result<Vec<u8>> {
        let rest = self.0.get(at as usize..).unwrap_or_default();
        Ok(rest[..rest.len().min(n as usize)].to_vec())
    }

    fn write(&mut self, at: u64, bytes: &[u8]) -> Result<()> {
        let place = self.0.get_mut(at as usize..).and_then(|rest| rest.get_mut(..bytes.len()));
        place.ok_or_else(|| damaged("this goes on after the end of the file"))?.copy_from_slice(bytes);
        Ok(())
    }
}

// WebP and PNG are both parts one after another, with a type and a length.

fn wipe_part(kind: &[u8], part: &mut [u8], work: &mut Work) -> Result<bool> {
    if kind.eq_ignore_ascii_case(b"exif") {
        let skip = if part.starts_with(NOTES) { NOTES.len() } else { 0 };
        return wipe_notes(&mut part[skip..], work);
    }
    Ok(matches!(kind, b"XMP " | b"iTXt") && wipe_text(part, work)?)
}

fn wipe_webp(b: &mut [u8], work: &mut Work) -> Result<bool> {
    let mut any = false;
    let mut at = 12;
    while at + 8 <= b.len() {
        let bytes = Order::Little.four(b, at + 4)?;
        let kind = letters(b, at).to_vec();
        let end = b.len().min(at + 8 + bytes);
        any |= wipe_part(&kind, &mut b[at + 8..end], work)?;
        at += 8 + bytes + bytes % 2;
    }
    Ok(any)
}

fn wipe_png(b: &mut [u8], work: &mut Work) -> Result<bool> {
    let mut any = false;
    let mut at = 8;
    while at + 12 <= b.len() {
        let end = at + 8 + Order::Big.four(b, at)?;
        let kind = letters(b, at + 4).to_vec();
        let inside = end.min(b.len());
        if wipe_part(&kind, &mut b[at + 8..inside], work)? {
            let sum = check_sum(&b[at + 4..inside]).to_be_bytes();
            b.get_mut(end..end + 4).ok_or_else(|| damaged("a part is cut off"))?.copy_from_slice(&sum);
            any = true;
        }
        at = end + 4;
    }
    Ok(any)
}

/// CRC-32, which every part of a PNG ends with.
fn check_sum(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(!0, |sum, b| {
        (0..8).fold(sum ^ u32::from(*b), |sum, _| if sum & 1 == 1 { sum >> 1 ^ 0xedb8_8320 } else { sum >> 1 })
    })
}
