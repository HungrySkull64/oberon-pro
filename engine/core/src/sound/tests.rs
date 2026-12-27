use super::chain::{Chain, Step};
use super::*;

/// Every effect the engine has, with values that make it do something. A lasting tone stands in
/// for the noise.
fn step(kind: &str) -> Step {
    let numbers: &[(&str, f64)] = match kind {
        "clicks" => &[("amount", 55.0), ("longest", 2.0)],
        "deess" => &[("amount", 100.0), ("from", -50.0), ("freq", 5500.0)],
        "denoise" => &[("amount", 20.0), ("extra", 2.0), ("smooth", 60.0)],
        "dry" => &[("amount", 55.0), ("tail", 0.6)],
        "even" => &[("level", -10.0), ("strength", 80.0), ("most", 18.0), ("speed", 5.0)],
        "hum" => &[("base", 60.0), ("times", 8.0), ("depth", 30.0), ("width", 3.0)],
        "leveler" => &[("threshold", -24.0), ("ratio", 4.0), ("attack", 8.0), ("release", 160.0), ("gain", 4.0)],
        "limiter" => &[("boost", 14.0), ("top", -1.0), ("release", 120.0)],
        "polish" => &[("warm", 25.0), ("mud", 35.0), ("clear", 45.0), ("air", 35.0), ("punch", 45.0), ("softs", 40.0)],
        "rescue" => &[
            ("noise", 18.0),
            ("wind", 25.0),
            ("reach", 500.0),
            ("echo", 20.0),
            ("tail", 0.6),
            ("cut", 75.0),
            ("clear", 40.0),
            ("even", 70.0),
            ("level", -18.0),
        ],
        "spots" => &[("strength", 100.0)],
        "unclip" => &[("top", -9.0), ("level", -4.0)],
        "wind" => &[("amount", 60.0), ("reach", 500.0), ("cut", 70.0)],
        _ => &[],
    };
    let values = Values {
        names: numbers.iter().map(|(name, _)| name.to_string()).collect(),
        numbers: numbers.iter().map(|(_, v)| *v).collect(),
        lists: vec![("spots".into(), vec![0.2, 0.4, 300.0, 2000.0, f64::NAN])],
        ..Values::default()
    };
    Step { id: 1, kind: kind.into(), values, t: 0.0, block: 0, places: Vec::new() }
}

const KINDS: [&str; 13] = [
    "clicks", "deess", "denoise", "dry", "even", "hum", "leveler", "limiter", "polish", "rescue", "spots", "unclip",
    "wind",
];

/// A deep tone in each ear, and a high one in both.
fn tone(frames: usize) -> Vec<f32> {
    let ears = |i: usize| [0.06, 0.011].map(|step| (i as f32 * step).sin() * 0.4 + (i as f32 * 1.1).sin() * 0.05);
    (0..frames).flat_map(ears).collect()
}

/// `s` with an effect on it, `size` sample frames at a time.
fn in_pieces(s: &[f32], kind: &str, size: usize) -> Vec<f32> {
    let mut s = s.to_vec();
    let mut step = step(kind);
    let mut chain = Chain::default();
    for part in s.chunks_mut(2 * size) {
        assert!(chain.run(part, &step));
        step.t += size as f64 / RATE;
    }
    s
}

#[test]
fn effects_sound_the_same_however_the_sound_is_cut_up() {
    let s = tone(24000);
    for kind in KINDS {
        let whole = in_pieces(&s, kind, 24000);
        assert!(whole != s, "{kind} does nothing");
        assert!(whole.iter().all(|v| v.abs() < 2.5), "{kind} is too loud");
        let cut = in_pieces(&s, kind, 1111);
        let off = whole.iter().zip(&cut).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
        assert!(off < 1e-6, "{kind} is off by {off}");
    }
}

#[test]
fn a_copy_goes_on_from_where_it_was_made() {
    let s = tone(12000);
    for kind in KINDS {
        let next = |chain: &mut Chain| {
            let mut s = s.clone();
            assert!(chain.run(&mut s, &step(kind)));
            s
        };
        let mut chain = Chain::default();
        next(&mut chain);
        let mut copy = chain.clone();
        let second = next(&mut chain);
        next(&mut chain);
        assert_eq!(next(&mut copy), second, "{kind}");
    }
}

#[test]
fn two_of_the_same_effect_do_not_mix_up() {
    let (first, second) = (step("limiter"), Step { id: 2, ..step("limiter") });
    let mut chain = Chain::default();
    let mut s = tone(5000);
    chain.run(&mut s, &first);
    chain.run(&mut s, &second);
    let mut apart = tone(5000);
    Chain::default().run(&mut apart, &first);
    Chain::default().run(&mut apart, &second);
    assert_eq!(s, apart);
}

#[test]
fn a_control_that_moves_has_a_value_for_each_block() {
    let mut s = vec![0.1; 2 * 192];
    let mut step = step("limiter");
    step.block = 64;
    step.values.numbers = [0.0, 6.0, 12.0].iter().flat_map(|boost| [*boost, -1.0, 120.0]).collect();
    assert!(Chain::default().run(&mut s, &step));
    // It holds sound back by 96: the first block comes out in the second, and so on.
    assert!((s[2 * 100] - 0.1).abs() < 1e-6);
    assert!((s[2 * 180] - 0.1 * db_gain(6.0) as f32).abs() < 1e-6);
}

#[test]
fn what_is_not_known_or_damaged_does_no_harm() {
    let mut s = tone(5000);
    assert!(!Chain::default().run(&mut s, &step("nothing")));
    assert_eq!(s, tone(5000));
    let mut empty = step("rescue");
    empty.values = Values { lists: vec![("profile".into(), vec![1.0; 3])], ..Values::default() };
    assert!(Chain::default().run(&mut s, &empty));
    assert!(s.iter().all(|v| v.is_finite()));
}

#[test]
fn a_place_in_the_recording_is_found_between_those_given() {
    // Played backwards from second 6 on, at double speed.
    let place = |n: f64| 6.0 - 2.0 * (n / RATE);
    let places: Vec<f64> = (0..40).map(|i| place(i as f64 * 64.0 - 1024.0)).collect();
    let at = At { t: 0.0, places: &places, first: 64 };
    for n in [-1000, -1, 0, 63, 500] {
        assert!((at.place(n) - place(n as f64 + 64.0)).abs() < 1e-9);
    }
    assert_eq!(At { t: 2.0, places: &[], first: 0 }.place(48000), 3.0);
}
