//! Descriptions written as text in a video or photo (XMP, or a camera's own XML): the place
//! in them becomes spaces, so that the text stays as long as it was.

use super::bytes::{damaged, Work};
use regex::bytes::Regex;
use std::collections::HashMap;
use std::io::Result;
use std::ops::Range;
use std::sync::LazyLock;

/// Names of what says where, with any prefix.
const PLACE: &str =
    r"(?:[\w-]+:)?(?:\w*GPS\w*|Latitude\w*|Longitude\w*|City|State|Country\w*|Location\w*|Sublocation|ProvinceState)";
/// Bytes; a description is far shorter.
const LONGEST: usize = 4 << 20;

/// `~` stands for a name, and `_` for a space of any kind.
fn pattern(text: &str) -> Regex {
    let text = text.replace('~', PLACE).replace('_', r"[\s\xa0]");
    Regex::new(&format!("(?i-u){text}")).expect("a fixed pattern")
}

/// Each has the value between quotes in group 1 or 2.
static VALUES: LazyLock<[Regex; 2]> =
    LazyLock::new(|| [pattern(r#"_~_*=_*(?:"([^"]*)"|'([^']*)')"#), pattern(r#"_name="~"_+value="([^"]*)""#)]);
static OPENS: LazyLock<Regex> = LazyLock::new(|| pattern(r"<(~)(?:_[^>]*)?>"));
static CLOSES: LazyLock<Regex> = LazyLock::new(|| pattern(r"</(~)>"));

/// Wipes it in the bytes themselves; true if there was any.
pub fn wipe_text(bytes: &mut [u8], work: &mut Work) -> Result<bool> {
    if bytes.len() > LONGEST {
        return Err(damaged("this description is too long"));
    }
    work.take(bytes.len())?;
    let mut any = false;
    for values in VALUES.iter() {
        let found: Vec<Range<usize>> =
            values.captures_iter(bytes).filter_map(|c| Some(c.get(1).or(c.get(2))?.range())).collect();
        for value in found {
            any |= blank(&mut bytes[value]);
        }
    }
    for inside in between_names(bytes) {
        any |= blank_words(&mut bytes[inside]);
    }
    Ok(any)
}

/// What lies between <name …> and the next </name>, for every name of a place.
fn between_names(bytes: &[u8]) -> Vec<Range<usize>> {
    let mut ends: HashMap<Vec<u8>, Vec<Range<usize>>> = HashMap::new();
    for close in CLOSES.captures_iter(bytes) {
        ends.entry(close[1].to_ascii_lowercase()).or_default().push(close.get_match().range());
    }
    let mut out: Vec<Range<usize>> = Vec::new();
    let mut done = 0;
    for open in OPENS.captures_iter(bytes) {
        let tag = open.get_match();
        let Some(closes) = ends.get(&open[1].to_ascii_lowercase()).filter(|_| tag.start() >= done) else {
            continue;
        };
        if let Some(close) = closes.get(closes.partition_point(|c| c.start < tag.end())) {
            out.push(tag.end()..close.start);
            done = close.end;
        }
    }
    out
}

/// True if that changed anything.
fn blank(words: &mut [u8]) -> bool {
    let any = words.iter().any(|b| *b != b' ');
    words.fill(b' ');
    any
}

/// The words, but not the tags among them.
fn blank_words(text: &mut [u8]) -> bool {
    let mut any = false;
    let mut from = 0;
    while from < text.len() {
        let mark = text[from..].iter().position(|b| matches!(b, b'<' | b'>')).map_or(text.len(), |n| from + n);
        if text.get(mark) != Some(&b'>') {
            any |= blank(&mut text[from..mark]);
        }
        from = mark + 1;
    }
    any
}
