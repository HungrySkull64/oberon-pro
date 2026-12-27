use super::*;

const RATE: f64 = 100.0;
const SECONDS: usize = 60;

/// The same uneven row of numbers from 0 to 1 every time.
fn numbers(mut seed: u64) -> impl FnMut() -> f32 {
    move || {
        seed = seed * 16807 % 2147483647;
        seed as f32 / 2147483647.0
    }
}

/// A microphone that hears each [who, from, to] as loudly as `hears` says.
fn microphone(talk: &[[usize; 3]], hears: impl Fn(usize) -> f32) -> Vec<f32> {
    let mut room = numbers(90);
    let mut peaks: Vec<f32> = (0..SECONDS * 100).map(|_| 0.002 + 0.002 * room()).collect();
    for (n, [who, from, to]) in talk.iter().enumerate() {
        let mut next = numbers(n as u64 + 7);
        let mut at = from * 100;
        while at < to * 100 {
            let loud = 0.25 + 0.5 * next();
            let end = (at + 8 + (next() * 14.0) as usize).min(to * 100);
            peaks[at..end].iter_mut().for_each(|p| *p = p.max(loud * hears(*who)));
            at = end + 3 + (next() * 12.0) as usize;
        }
    }
    peaks
}

const TALK: [[usize; 3]; 4] = [[0, 3, 12], [1, 13, 20], [0, 21, 30], [1, 40, 50]];

fn layer(peaks: &[f32], words: Option<usize>) -> Layer<'_> {
    Layer { peaks, from: 0.0, to: SECONDS as f64, words, pictured: false }
}

#[test]
fn each_is_taken_for_what_it_is_and_everyone_talks_when_they_do() {
    let own = |who| microphone(&TALK, move |x| if x == who { 1.0 } else { 0.12 });
    let (a, b) = (own(0), own(1));
    let room = microphone(&TALK, |_| 0.4);
    let mut next = numbers(5);
    let music: Vec<f32> = a.iter().map(|_| 0.1 + 0.05 * next()).collect();
    let layers = [layer(&a, Some(20)), layer(&b, None), layer(&room, Some(40)), layer(&music, Some(0))];
    let talk = read(&layers, RATE);
    let roles: Vec<Role> = talk.layers.iter().map(|l| l.role).collect();
    assert_eq!(roles, [Role::Talk, Role::Talk, Role::Copy, Role::Music]);
    for (who, l) in talk.layers.iter().take(2).enumerate() {
        let wanted: Vec<_> = TALK.iter().filter(|t| t[0] == who).collect();
        assert_eq!(l.turns.len(), wanted.len());
        for ([a, b], [_, from, to]) in l.turns.iter().zip(wanted) {
            assert!((a - *from as f64).abs() < 0.3 && (b - *to as f64).abs() < 0.3);
        }
    }
    let quiet = talk.heard.windows(2).filter(|w| w[1][0] - w[0][1] > 5.0).count();
    assert_eq!(quiet, 1, "a pause is only one when nobody talks");
    assert_eq!(talk.loudest.len(), a.len());
}

#[test]
fn a_camera_without_talk_is_idle_and_a_noise_is_a_sound() {
    let hum = vec![0.02; 6000];
    let camera = Layer { pictured: true, ..layer(&hum, None) };
    let roles = read(&[camera, layer(&hum, None)], RATE).layers;
    assert_eq!([roles[0].role, roles[1].role], [Role::Idle, Role::Sound]);
}

#[test]
fn clicks_and_short_gaps_do_not_count() {
    let mut peaks = vec![0.002f32; 1000];
    peaks[100..200].fill(0.5);
    peaks[210..300].fill(0.5);
    peaks[500..503].fill(0.5);
    assert_eq!(loud_runs(&peaks, RATE, 0.0, 10.0, SPLITS), [[1.0, 3.0]]);
    assert_eq!(loud_runs(&peaks, RATE, 0.0, 10.0, 0.05).len(), 2);
}

#[test]
fn times_and_numbers_that_make_no_sense_do_no_harm() {
    let odd = [f32::NAN, f32::INFINITY, -1.0, 0.0, 0.5];
    let times = [f64::NAN, f64::NEG_INFINITY, -3.0, 0.02, 1e300, f64::INFINITY];
    for from in times {
        for to in times {
            let layer = |n| Layer { peaks: &odd[..n], from, to, words: Some(n), pictured: false };
            assert_eq!(read(&[layer(5), layer(0), layer(2)], RATE).layers.len(), 3);
        }
    }
    assert!(read(&[], RATE).loudest.is_empty());
}
