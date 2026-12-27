//! Files that are damaged, or made to do harm. test/filmed-at.test.js has the real ones.

use super::movie::wipe_movie;
use super::picture::{wipe_picture, InMemory};
use super::text::wipe_text;
use super::*;
use std::time::{Duration, Instant};

fn cell(kind: &str, inside: &[u8]) -> Vec<u8> {
    [&(inside.len() as u32 + 8).to_be_bytes(), kind.as_bytes(), inside].concat()
}

fn numbers(list: &[u32]) -> Vec<u8> {
    list.iter().flat_map(|n| n.to_be_bytes()).collect()
}

/// A film with one track of this kind, and what its tables say about its pieces.
fn film(kind: &str, sizes: &[u32], chunks: &[u32], starts: &[u32]) -> Vec<u8> {
    let tables = [
        cell("stsd", &[0; 16]),
        cell("stsz", &numbers(sizes)),
        cell("stsc", &numbers(chunks)),
        cell("stco", &numbers(starts)),
    ];
    let about = cell("hdlr", &[&[0; 8], kind.as_bytes(), &[0; 12]].concat());
    let media = cell("mdia", &[about, cell("minf", &cell("stbl", &tables.concat()))].concat());
    let film = [cell("ftyp", b"isom"), cell("moov", &cell("trak", &media)), cell("mdat", b"here and there")];
    film.concat()
}

fn wiped(b: &mut [u8]) -> Result<()> {
    wipe_movie(&mut InMemory(b), &mut Work::default())
}

fn text(s: &str) -> (String, bool) {
    let mut b = s.as_bytes().to_vec();
    let any = wipe_text(&mut b, &mut Work::default()).unwrap();
    (String::from_utf8(b).unwrap(), any)
}

#[test]
fn a_description_keeps_all_but_the_place() {
    let had = r#"<a exif:GPSLatitude = "52" title="Sea" x:city='Rome'><p:City>Rome</p:City><City>"#;
    let has = r#"<a exif:GPSLatitude = "  " title="Sea" x:city='    '><p:City>    </p:City><City>"#;
    assert_eq!(text(had), (has.into(), true));
    assert_eq!(text(has), (has.into(), false), "nothing is left to wipe");
    let list = "<Location><rdf:li>Rome</rdf:li> or Bern</location> Rome";
    assert_eq!(text(list).0, "<Location><rdf:li>    </rdf:li>        </location> Rome");
    assert_eq!(text(r#"<m name="Latitude"  value="52"/>"#).0, r#"<m name="Latitude"  value="  "/>"#);
}

#[test]
fn nothing_goes_on_for_ever() {
    let started = Instant::now();
    for odd in ["<City>", " City=\"", "<City ", "</City>", "<City></State>", " GPSGPS", " GPS='\" name=\"City\" "] {
        let mut b = odd.repeat((3 << 20) / odd.len()).into_bytes();
        wipe_text(&mut b, &mut Work::default()).unwrap();
    }
    // Pieces that are all the same large part of the file, and boxes in boxes.
    let chunks: Vec<u32> = (0..5000).map(|_| 0).collect();
    let mut circles = film("meta", &[0, 1, u32::MAX], &[0, 1, 1, u32::MAX, 1], &[&[0, 5000][..], &chunks].concat());
    wiped(&mut circles).unwrap_or_default();
    let mut deep = Vec::new();
    for n in (1..20_000u32).rev() {
        deep.extend(numbers(&[n * 8]));
        deep.extend(b"udta");
    }
    assert!(wiped(&mut deep).is_err());
    assert!(started.elapsed() < Duration::from_secs(60), "{:?}", started.elapsed());
}

#[test]
fn a_track_that_points_outside_the_file_is_refused() {
    let good = film("meta", &[0, 4, 2], &[0, 1, 1, 2, 1], &[0, 1, 8]);
    assert!(wiped(&mut good.clone()).is_ok());
    for (sizes, starts) in [([0, 4, 2], 1 << 30), ([0, u32::MAX, 2], 8), ([0, 0, 2], 8)] {
        assert!(wiped(&mut film("meta", &sizes, &[0, 1, 1, 2, 1], &[0, 1, starts])).is_err());
    }
    assert!(wiped(&mut film("meta", &[0], &[0], &[0])).is_err(), "tables that are cut off");
}

/// Whatever is changed or cut off, it ends without a panic.
#[test]
fn any_damage_is_survived() {
    let mut seed = 5u64;
    let mut next = |most: usize| {
        seed = seed * 16807 % 2147483647;
        seed as usize % most
    };
    let named = cell("meta", &[cell("hdlr", b"mdta"), cell("keys", &numbers(&[0, 1])), cell("ilst", b"")].concat());
    let notes = [
        &b"II*\0\x08\0\0\0\x01\0\x25\x88\x04\0\x01\0\0\0\x1a\0\0\0\0\0\0\0\x01\0\x02\0\x05\0\x03\0\0\0\x2c"[..],
        &[0; 40],
    ]
    .concat();
    let xmp = b"<x:xmpmeta><City>Rome</City></x:xmpmeta>";
    let part = |kind: &[u8], inside: &[u8]| [kind, &(inside.len() as u32).to_le_bytes(), inside].concat();
    let webp = [&b"RIFF\0\0\0\0WEBP"[..], &part(b"EXIF", &notes), &part(b"XMP ", xmp)].concat();
    let png = [&b"\x89PNG\r\n\x1a\n"[..], &numbers(&[notes.len() as u32]), b"eXIf", &notes, &[0; 4]].concat();
    let film = [film("text", &[0, 0, 2, 3, 4], &[0, 1, 1, 2, 1], &[0, 1, 8]), named].concat();
    let jpeg = [&b"\xff\xd8Exif\0\0"[..], &notes, xmp, &film].concat();
    for good in [&film, &jpeg, &webp, &png] {
        for _ in 0..20_000 {
            let mut b = good[..1 + next(good.len())].to_vec();
            for _ in 0..next(6) {
                let at = next(b.len());
                b[at] = [0, 1, 8, 127, 255, next(256) as u8][next(6)];
            }
            let long = b.len();
            let _ = wiped(&mut b.clone());
            let _ = wipe_picture(&mut b, &mut Work::default());
            assert_eq!(b.len(), long);
        }
    }
}
