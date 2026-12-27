//! Where a subject is in every frame it was followed through, worked out from its outlines,
//! for what goes along with it.

use super::{unsqueezed, FRAMES, PACKED, SIDE};
use std::thread;

/// Fewer cells inside are crumbs, not the subject.
const LEAST: u32 = 6;
/// Two levels in a byte are inside when these bits are set: that is 8 and more.
const LEFT: u8 = 0x80;
const RIGHT: u8 = 0x08;

/// x, y, size, and then the left, top, right and bottom of the box around it, all 0 to 1
/// over the picture. x, y is the middle of what the outline covers, which is steadier than
/// the middle of the box when an arm goes up. The size is the side of a square that covers
/// as much.
pub type Place = [f64; 7];

/// The places in `count` frames, the first of them `skip` frames into the first part. While
/// the subject was hidden it is on the way from where it went to where it came back. Empty
/// if it was never seen.
pub fn path(parts: &[&[u8]], skip: usize, count: usize) -> Vec<Place> {
    let threads = thread::available_parallelism().map_or(1, |n| n.get());
    let share = parts.len().div_ceil(threads).max(1);
    let seen: Vec<Option<Place>> = thread::scope(|s| {
        let some: Vec<_> = parts.chunks(share).map(|some| s.spawn(|| places_in(some))).collect();
        some.into_iter().flat_map(|t| t.join().unwrap_or_default()).collect()
    });
    filled(seen.get(skip..seen.len().min(skip + count)).unwrap_or_default())
}

fn places_in(parts: &[&[u8]]) -> Vec<Option<Place>> {
    let places = |part: &&[u8]| match unsqueezed(part) {
        Some(bytes) => bytes.chunks(PACKED).map(place_of).collect(),
        None => vec![None; FRAMES],
    };
    parts.iter().flat_map(places).collect()
}

/// The place of one packed outline, or None if nothing is in it.
fn place_of(outline: &[u8]) -> Option<Place> {
    let [mut cells, mut across, mut down] = [0u32; 3];
    let [mut left, mut top, mut right, mut bottom] = [SIDE, SIDE, 0, 0];
    for (y, row) in outline.chunks(SIDE / 2).enumerate() {
        let mut here = 0;
        for (i, b) in row.iter().enumerate().filter(|(_, b)| *b & (LEFT | RIGHT) != 0) {
            for x in [(b & LEFT != 0).then_some(2 * i), (b & RIGHT != 0).then_some(2 * i + 1)].into_iter().flatten() {
                here += 1;
                across += x as u32;
                left = left.min(x);
                right = right.max(x + 1);
            }
        }
        if here > 0 {
            cells += here;
            down += here * y as u32;
            top = top.min(y);
            bottom = y + 1;
        }
    }
    if cells < LEAST {
        return None;
    }
    let (n, side) = (f64::from(cells), SIDE as f64);
    let middle = |sum: u32| (f64::from(sum) + n / 2.0) / n / side;
    let [left, top, right, bottom] = [left, top, right, bottom].map(|v| v as f64 / side);
    Some([middle(across), middle(down), n.sqrt() / side, left, top, right, bottom])
}

fn filled(places: &[Option<Place>]) -> Vec<Place> {
    let seen: Vec<(usize, Place)> = places.iter().enumerate().filter_map(|(i, p)| Some((i, (*p)?))).collect();
    let (Some(first), Some(last)) = (seen.first(), seen.last()) else {
        return Vec::new();
    };
    let mut next = 0; // of `seen`: the first at or after the frame
    let at = |i: usize| {
        while next < seen.len() && seen[next].0 < i {
            next += 1;
        }
        let (to, b) = seen.get(next).unwrap_or(last);
        let (from, a) = if next > 0 { &seen[next - 1] } else { first };
        if i >= *to || from >= to {
            return *b;
        }
        let share = (i - from) as f64 / (to - from) as f64;
        std::array::from_fn(|k| a[k] + (b[k] - a[k]) * share)
    };
    (0..places.len()).map(at).collect()
}

#[cfg(test)]
mod tests {
    use super::super::{write, LEVELS};
    use super::*;

    /// An outline with boxes in it: [left, top, right, bottom] in sixteenths of the picture.
    fn outline(boxes: &[[usize; 4]]) -> Vec<u8> {
        let inside =
            |x: usize, y: usize| boxes.iter().any(|[l, t, r, b]| (*l..*r).contains(&x) && (*t..*b).contains(&y));
        (0..LEVELS).map(|i| if inside(i % SIDE / 16, i / SIDE / 16) { 8 } else { 7 }).collect()
    }

    fn part(outlines: &[(usize, Vec<u8>)]) -> Vec<u8> {
        write(None, 0..0, &outlines.iter().map(|(at, o)| (*at, o.as_slice())).collect::<Vec<_>>())
    }

    fn place(boxes: &[[usize; 4]]) -> Place {
        path(&[&part(&[(0, outline(boxes))])], 0, 1)[0]
    }

    #[test]
    fn a_place_is_the_middle_size_and_box_of_what_is_inside() {
        assert_eq!(place(&[[4, 0, 8, 4]]), [0.375, 0.125, 0.25, 0.25, 0.0, 0.5, 0.25]);
        let mut crumbs = vec![0; LEVELS];
        crumbs[1000..1005].fill(15);
        assert!(path(&[&part(&[(0, crumbs)])], 0, 1).is_empty());
    }

    #[test]
    fn the_middle_hardly_moves_when_an_arm_goes_up_though_the_box_does() {
        let body = [4, 6, 12, 16];
        let (a, b) = (place(&[body]), place(&[body, [11, 0, 12, 6]]));
        assert!(a[1] - b[1] < 0.05 && a[4] - b[4] > 0.3);
    }

    #[test]
    fn hidden_frames_are_filled_in_on_the_way_and_held_at_the_ends() {
        let gone = || vec![0; LEVELS];
        let frames = [gone(), outline(&[[2, 6, 4, 8]]), gone(), gone(), gone(), outline(&[[10, 6, 12, 8]]), gone()];
        let all = part(&frames.into_iter().enumerate().collect::<Vec<_>>());
        let x = |at: &[Place]| at.iter().map(|p| p[0] * 16.0).collect::<Vec<_>>();
        assert_eq!(x(&path(&[&all], 0, 7)), [3.0, 3.0, 5.0, 7.0, 9.0, 11.0, 11.0]);
        // From the second part on, with a damaged one between.
        let some = path(&[&all, b"damaged", &all], FRAMES - 1, FRAMES + 3);
        assert_eq!(some.len(), FRAMES + 3);
        assert!(some.iter().all(|p| p[0] * 16.0 == 3.0), "only what is asked for counts");
        assert!(path(&[&all], 40, 5).is_empty() && path(&[], 0, 5).is_empty());
    }
}
