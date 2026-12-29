use super::desk::Piece;
use super::mixer::{Mixer, Numbered, Order, EDIT};
use super::pages::*;
use super::source::{Got, Reader, Studio, Tape};
use super::PAGE;
use crate::sound::chain::Step;
use crate::sound::Values;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

const TRACK: u32 = 1;
const OTHER: u32 = 2;
const CLIP: u32 = 10;

/// A file whose sound is `level(frame)`, of which `ready` sample frames are decoded.
#[derive(Clone)]
pub struct Given {
    level: fn(usize) -> f32,
    at: usize,
    end: usize,
    ready: Arc<AtomicUsize>,
}

impl Given {
    pub fn read(&mut self) -> Got<Vec<f32>> {
        if self.at == self.end {
            return Got::Over;
        }
        let until = self.end.min(self.at + 5000);
        if self.ready.load(Ordering::Relaxed) < until {
            return Got::Later;
        }
        let s = (self.at..until).flat_map(|i| [(self.level)(i); 2]).collect();
        self.at = until;
        Got::Sound(s)
    }
}

fn given(level: fn(usize) -> f32, at: usize, end: usize) -> Given {
    Given { level, at, end, ready: Arc::new(AtomicUsize::new(usize::MAX)) }
}

fn ramp(i: usize) -> f32 {
    i as f32 / 1e6
}

fn voice(stream: u32, reading: Reading, at: usize, end: usize) -> NewVoice {
    NewVoice { stream, reading, bend: None, endless: false, at: at as i64, end: end as i64 }
}

fn effect(kind: &str, numbers: &[(&str, f64)], delay: usize) -> Effects {
    let values = Values {
        names: numbers.iter().map(|x| x.0.into()).collect(),
        numbers: numbers.iter().map(|x| x.1).collect(),
        ..Values::default()
    };
    Effects { steps: vec![Step { id: 1, kind: kind.into(), values, t: 0.0, block: 0, places: vec![] }], delay }
}

fn page<T>(stream: u32, number: usize, page: T) -> Numbered<T> {
    Numbered { stream, number, page }
}

fn level(stream: u32, gain: f64) -> StripLevel {
    StripLevel { stream, left: gain, right: gain, duck: None }
}

/// Piece `number` of an edit with these tracks, of which nothing is to be read ahead.
fn order(number: usize, strips: Vec<StripLevel>, voices: &[NewVoice]) -> Order {
    let pages = strips.iter().enumerate().map(|(i, strip)| {
        let opens = voices.iter().skip(i).step_by(strips.len()).filter(|_| number == 0).cloned().collect();
        page(strip.stream, number, StripPage { opens, ..StripPage::default() })
    });
    Order {
        strips: pages.collect(),
        ends: vec![page(EDIT, number, EndPage { volume: 0.0, is_mono: false })],
        voices: voices.iter().map(|v| page(v.stream, number, VoicePage::default())).collect(),
        mixes: vec![page(EDIT, number, MixPage { strips, ..MixPage::default() })],
        ..Order::default()
    }
}

fn mixer() -> Mixer {
    Mixer::new("", 4).unwrap()
}

fn take(mixer: &Mixer) -> Piece {
    let start = Instant::now();
    loop {
        if let Some(piece) = mixer.take().unwrap() {
            return piece;
        }
        assert!(start.elapsed() < Duration::from_secs(10), "no piece comes");
        std::thread::sleep(Duration::from_millis(1));
    }
}

fn left(piece: &Piece) -> Vec<f32> {
    piece.sound.iter().step_by(2).copied().collect()
}

#[test]
fn clips_are_added_up_where_they_belong() {
    let mixer = mixer();
    let end = 2 * PAGE;
    let a = voice(CLIP, Reading::Forwards(Opening::Given(given(ramp, 0, end))), 100, end);
    let b = voice(CLIP + 1, Reading::Forwards(Opening::Given(given(|_| 0.5, 0, 3000))), PAGE - 1000, end);
    for number in 0..2 {
        let strips = vec![level(TRACK, 1.0), level(OTHER, 0.5)];
        mixer.order(order(number, strips, &[a.clone(), b.clone()]));
    }
    let s = [left(&take(&mixer)), left(&take(&mixer))].concat();
    assert_eq!(s.len(), end);
    for (i, x) in s.iter().enumerate() {
        let other = if (PAGE - 1000..PAGE + 2000).contains(&i) { 0.25 } else { 0.0 };
        let want = if i < 100 { 0.0 } else { ramp(i - 100) } + other;
        assert!((x - want).abs() < 1e-6, "{x} at {i}, not {want}");
    }
}

#[test]
fn it_waits_for_a_slow_file_but_in_a_hurry_goes_on_without_it() {
    let mixer = mixer();
    let slow = Given { ready: Arc::default(), ..given(ramp, 0, 9 * PAGE) };
    let ready = slow.ready.clone();
    let v = [voice(CLIP, Reading::Forwards(Opening::Given(slow)), 0, 9 * PAGE)];
    mixer.order(order(0, vec![level(TRACK, 1.0)], &v));
    std::thread::sleep(Duration::from_millis(30));
    assert!(mixer.take().unwrap().is_none());
    assert_eq!(mixer.waiting_for(), Some(CLIP));
    mixer.hurry(true);
    assert!(take(&mixer).sound.iter().all(|x| *x == 0.0));
    // What came too late isn't heard later on.
    ready.store(usize::MAX, Ordering::Relaxed);
    mixer.order(order(1, vec![level(TRACK, 1.0)], &v));
    assert_eq!(left(&take(&mixer)), (PAGE..2 * PAGE).map(ramp).collect::<Vec<_>>());
}

#[test]
fn going_back_gives_the_same_sound_or_with_other_settings_another() {
    let mut mixer = mixer();
    let v = [voice(CLIP, Reading::Forwards(Opening::Given(given(ramp, 0, 9 * PAGE))), 0, 9 * PAGE)];
    let echo = |number| {
        let mut order = order(number, vec![level(TRACK, 1.0)], &v);
        order.voices[0].page.effects = effect("echo", &[("time", 100.0), ("feedback", 50.0), ("mix", 50.0)], 0);
        order
    };
    let once: Vec<_> = (0..5)
        .map(|number| {
            mixer.order(echo(number));
            take(&mixer).sound
        })
        .collect();
    // Some of what was ordered may be made already, or not.
    mixer.order(echo(5));
    for start in [2, 1, 4] {
        mixer.back(start);
        for (number, before) in once.iter().enumerate().skip(start) {
            mixer.order(echo(number));
            assert!(take(&mixer).sound == *before, "piece {number}");
        }
    }
    mixer.back(3);
    mixer.order(order(3, vec![level(TRACK, 0.5)], &v));
    assert_eq!(left(&take(&mixer))[7], ramp(3 * PAGE + 7) / 2.0);
}

#[test]
fn effects_that_hear_ahead_stay_in_step() {
    let mixer = mixer();
    let v = [voice(CLIP, Reading::Forwards(Opening::Given(given(ramp, 0, PAGE + 50))), 0, 2 * PAGE)];
    let wait = 96;
    let limiter = || effect("limiter", &[("boost", 0.0), ("top", 0.0), ("release", 100.0)], wait);
    let mut first = order(0, vec![level(TRACK, 1.0)], &v);
    let mut second = order(1, vec![level(TRACK, 1.0)], &v);
    first.voices.append(&mut second.voices);
    first.voices.push(page(CLIP, 2, VoicePage::default()));
    first.voices.iter_mut().for_each(|v| v.page.effects = limiter());
    mixer.order(first);
    mixer.order(second);
    let s = [left(&take(&mixer)), left(&take(&mixer))].concat();
    for (i, x) in s.iter().enumerate() {
        let want = if i < PAGE + 50 { ramp(i) } else { 0.0 };
        assert!((x - want).abs() < 1e-6, "{x} at {i}, not {want}");
    }
}

#[test]
fn a_recording_plays_backwards_across_its_parts() {
    let mixer = mixer();
    let v = [voice(CLIP, Reading::Backwards, 0, 2 * PAGE)];
    // Two parts: the first heard goes on for 200 sample frames under the second.
    let part = |at: usize, to: usize, lead, join, is_last| BackPage {
        opening: Opening::Given(given(ramp, at, to)),
        lead,
        frames: to - at - lead,
        join,
        is_last,
    };
    let mut first = order(0, vec![level(TRACK, 1.0)], &v);
    first.backs =
        vec![page(CLIP, 0, part(8000 - 500, 20_000, 300, 200, false)), page(CLIP, 1, part(0, 8000, 0, 0, true))];
    mixer.order(first);
    mixer.order(order(1, vec![level(TRACK, 1.0)], &v));
    let s = [left(&take(&mixer)), left(&take(&mixer))].concat();
    for (i, x) in s.iter().enumerate() {
        let want = if i < 20_000 { ramp(19_999 - i) } else { 0.0 };
        assert!((x - want).abs() < 1e-6, "{x} at {i}, not {want}");
    }
}

#[test]
fn an_edit_placed_in_another_is_mixed_first() {
    let mixer = mixer();
    let inner = 50;
    let file = voice(CLIP, Reading::Forwards(Opening::Given(given(ramp, 0, 2 * PAGE))), 0, 2 * PAGE);
    let placed = voice(CLIP + 1, Reading::Forwards(Opening::Edit { stream: inner, frames: PAGE + 9 }), 0, 3 * PAGE);
    for number in 0..2 {
        let mut all = order(number, vec![level(TRACK, 1.0)], std::slice::from_ref(&placed));
        let within = order(number, vec![level(OTHER, 0.5)], std::slice::from_ref(&file));
        all.strips.extend(within.strips);
        all.voices.extend(within.voices);
        all.mixes.push(page(inner, number, MixPage { strips: vec![level(OTHER, 0.5)], ..MixPage::default() }));
        all.ends.push(page(inner, number, EndPage { volume: 0.0, is_mono: false }));
        mixer.order(all);
    }
    let s = [left(&take(&mixer)), left(&take(&mixer))].concat();
    for (i, x) in s.iter().enumerate() {
        let want = if i < PAGE + 9 { ramp(i) / 2.0 } else { 0.0 };
        assert!((x - want).abs() < 1e-6, "{x} at {i}, not {want}");
    }
}

#[test]
fn a_page_that_is_missing_is_told() {
    let mixer = mixer();
    mixer.order(Order::default());
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(10) {
        if let Err(trouble) = mixer.take() {
            assert!(trouble.contains("no page"), "{trouble}");
            return;
        }
        std::thread::sleep(Duration::from_millis(1));
    }
    panic!("nothing was said");
}

#[test]
fn a_file_that_is_gone_is_told_once_and_the_rest_is_heard() {
    let mixer = mixer();
    let gone = voice(CLIP, Reading::Forwards(Opening::File { path: "/not/here.wav".into(), start: 0.0 }), 0, 2 * PAGE);
    let there = voice(CLIP + 1, Reading::Forwards(Opening::Given(given(|_| 0.5, 0, 2 * PAGE))), 0, 2 * PAGE);
    for number in 0..2 {
        let strips = vec![level(TRACK, 1.0), level(OTHER, 1.0)];
        mixer.order(order(number, strips, &[gone.clone(), there.clone()]));
    }
    let [first, second] = [take(&mixer), take(&mixer)];
    assert!(first.trouble.is_some() && second.trouble.is_none());
    for x in [left(&first), left(&second)].concat() {
        assert!((x - 0.5).abs() < 1e-6, "{x}");
    }
}

#[test]
fn a_long_clip_is_let_go_without_running_out_of_stack() {
    let mut studio = Studio::new("");
    let start = Tape::new(Reader::Given(given(ramp, 0, usize::MAX)));
    let mut tape = start.clone();
    let mut sound = Vec::new();
    for _ in 0..30_000 {
        assert!(matches!(tape.read(&mut studio, &mut sound), Got::Sound(())));
        sound.clear();
    }
    drop(start);
}
