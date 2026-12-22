//! Finds the beats in made-up drum patterns.

use wavecut_core::beats::find_beats;

const RATE: f64 = 12_000.0;

/// Drums at a tempo: a kick on beats one and three, a snare on two and four, and
/// hi-hats between, starting `from` seconds in.
fn drums(bpm: f64, from: f64, seconds: f64) -> Vec<f32> {
    let mut s = vec![0f32; (seconds * RATE) as usize];
    let mut noise = 12345u32;
    let mut hit = |at: f64, hz: f64, loud: f64, hiss: f64| {
        let start = (at * RATE) as usize;
        for i in 0..(0.12 * RATE) as usize {
            let Some(x) = s.get_mut(start + i) else { break };
            noise = noise.wrapping_mul(1664525).wrapping_add(1013904223);
            let n = (noise >> 16) as f64 / 32768.0 - 1.0;
            let t = i as f64 / RATE;
            let tone = (2.0 * std::f64::consts::PI * hz * t).sin();
            *x += (loud * (-t * 35.0).exp() * (tone * (1.0 - hiss) + n * hiss)) as f32;
        }
    };
    let beat = 60.0 / bpm;
    let mut n = 0;
    while from + n as f64 * beat < seconds {
        let at = from + n as f64 * beat;
        if n % 2 == 0 {
            hit(at, 60.0, if n % 4 == 0 { 0.9 } else { 0.6 }, 0.05);
        } else {
            hit(at, 200.0, 0.5, 0.7);
        }
        hit(at + beat / 2.0, 0.0, 0.15, 1.0);
        n += 1;
    }
    s
}

#[test]
fn finds_the_tempo_and_the_beats() {
    for (bpm, from) in [(90.0, 0.3), (100.0, 1.1), (120.0, 0.0), (128.0, 0.52), (140.0, 0.2), (93.7, 0.41)] {
        let b = find_beats(&drums(bpm, from, 60.0)).unwrap();
        assert!((b.bpm - bpm).abs() < 0.03, "{bpm}: found {}", b.bpm);
        let bar = 4.0 * 60.0 / bpm;
        let off = (b.first - from + bar / 2.0).rem_euclid(bar) - bar / 2.0;
        assert!(off.abs() < 0.012, "{bpm}: bars are off by {off} s (first {})", b.first);
        assert!(b.sure > 0.3, "{bpm}: only {} sure", b.sure);
    }
}

#[test]
fn is_unsure_when_there_is_no_beat() {
    let mut noise = 1u32;
    let hiss: Vec<f32> = (0..(30.0 * RATE) as usize)
        .map(|_| {
            noise = noise.wrapping_mul(1664525).wrapping_add(1013904223);
            ((noise >> 16) as f32 / 32768.0 - 1.0) * 0.3
        })
        .collect();
    assert!(find_beats(&hiss).is_none_or(|b| b.sure < 0.15));
    assert_eq!(find_beats(&vec![0.0; (30.0 * RATE) as usize]), None);
    assert_eq!(find_beats(&[0.1; 100]), None);
}
