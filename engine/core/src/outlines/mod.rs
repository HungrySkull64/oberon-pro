//! The outlines of a followed subject, as a project keeps them (src/app/subject/reel.js).
//!
//! An outline is `SIDE` x `SIDE` levels over the whole picture, 0 to 15: low is outside the
//! subject and high is inside. A part has `FRAMES` of them, two levels to a byte, each as
//! what changed since the one before, squeezed. Projects come from other people too, so a
//! part can be damaged, or made to unpack into far more than it should.

mod path;

pub use path::{path, Place};

use miniz_oxide::deflate::compress_to_vec_zlib;
use miniz_oxide::inflate::decompress_to_vec_zlib_with_limit;
use std::ops::Range;

pub const SIDE: usize = 256;
/// Levels in an outline.
pub const LEVELS: usize = SIDE * SIDE;
/// Frames in a part.
pub const FRAMES: usize = 32;

const PACKED: usize = LEVELS / 2;
const EFFORT: u8 = 6;

/// The outlines of a part, still two levels to a byte. None if it is damaged.
fn unsqueezed(part: &[u8]) -> Option<Vec<u8>> {
    let mut bytes = decompress_to_vec_zlib_with_limit(part, FRAMES * PACKED).ok()?;
    if bytes.len() != FRAMES * PACKED {
        return None;
    }
    for i in PACKED..bytes.len() {
        bytes[i] ^= bytes[i - PACKED];
    }
    Some(bytes)
}

/// The levels of all outlines of a part, one after another. None if it is damaged.
pub fn read(part: &[u8]) -> Option<Vec<u8>> {
    Some(unsqueezed(part)?.iter().flat_map(|b| [b >> 4, b & 15]).collect())
}

/// A part with new outlines, each with its place in the part. `old` is the part they go in,
/// if there is one, which has outlines at `had`.
pub fn write(old: Option<&[u8]>, had: Range<usize>, outlines: &[(usize, &[u8])]) -> Vec<u8> {
    let kept = old.and_then(unsqueezed);
    let mut bytes = vec![0; FRAMES * PACKED];
    for i in 0..FRAMES {
        let (before, rest) = bytes.split_at_mut(i * PACKED);
        let here = &mut rest[..PACKED];
        if let Some((_, levels)) = outlines.iter().rev().find(|(at, _)| *at == i) {
            for (b, pair) in here.iter_mut().zip(levels.as_chunks::<2>().0) {
                *b = pair[0] << 4 | (pair[1] & 15);
            }
        } else if let Some(kept) = kept.as_ref().filter(|_| had.contains(&i)) {
            here.copy_from_slice(&kept[i * PACKED..(i + 1) * PACKED]);
        } else if i > 0 {
            // Frames there is no outline for repeat the one before, which takes no room.
            here.copy_from_slice(&before[(i - 1) * PACKED..]);
        }
    }
    for i in (PACKED..bytes.len()).rev() {
        bytes[i] ^= bytes[i - PACKED];
    }
    compress_to_vec_zlib(&bytes, EFFORT)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An outline told apart by its number.
    fn outline(n: usize) -> Vec<u8> {
        (0..LEVELS).map(|i| if i < n * 100 { 15 } else { (i % 7) as u8 }).collect()
    }

    fn frame(part: &[u8], i: usize) -> Vec<u8> {
        read(part).unwrap()[i * LEVELS..(i + 1) * LEVELS].to_vec()
    }

    #[test]
    fn outlines_come_back_as_they_were() {
        let (a, b) = (outline(4), outline(5));
        let part = write(None, 0..0, &[(4, &a), (5, &b)]);
        assert!(frame(&part, 4) == a && frame(&part, 5) == b);
        assert!(frame(&part, 3) == vec![0; LEVELS], "nothing before the first");
        assert!(frame(&part, 31) == b, "the last goes on");
    }

    #[test]
    fn new_ones_join_those_that_were_there() {
        let (a, b, c) = (outline(4), outline(5), outline(9));
        let part = write(None, 0..0, &[(4, &a), (5, &b)]);
        let more = write(Some(&part), 4..6, &[(5, &c), (6, &a)]);
        assert!(frame(&more, 4) == a && frame(&more, 5) == c && frame(&more, 6) == a);
        assert!(frame(&more, 20) == a, "what only repeated the old last one is not kept");
    }

    #[test]
    fn damaged_parts_and_those_that_unpack_into_too_much_give_nothing() {
        let part = write(None, 0..0, &[(0, &outline(1))]);
        assert!(read(&part[..part.len() / 2]).is_none());
        assert!(read(b"not packed").is_none() && read(&[]).is_none());
        for size in [FRAMES * PACKED - 1, FRAMES * PACKED + 1, 50_000_000] {
            assert!(read(&compress_to_vec_zlib(&vec![0; size], 1)).is_none(), "{size}");
        }
    }

    #[test]
    fn whatever_is_in_a_part_it_is_read_or_refused() {
        let whole = write(None, 0..0, &[(3, &outline(3)), (9, &outline(9))]);
        let mut seed = 7u64;
        let mut next = |most: usize| {
            seed = seed * 16807 % 2147483647;
            seed as usize % most
        };
        for _ in 0..300 {
            let mut part = whole[..1 + next(whole.len())].to_vec();
            for _ in 0..next(4) {
                let at = next(part.len());
                part[at] = next(256) as u8;
            }
            assert!(read(&part).is_none_or(|levels| levels.len() == FRAMES * LEVELS));
            assert!([0, 10].contains(&path(&[&part, &whole], FRAMES, 10).len()));
        }
    }
}
