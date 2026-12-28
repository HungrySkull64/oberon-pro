//! Slow motion with pictures drawn in between, of a generated clip in which a ball rolls
//! over a pattern. Skipped when FFmpeg isn't installed.

use oberon_core::exact::{exact_moment, Stop};
use oberon_core::player::{Player, PlayerConfig};
use oberon_core::time::Rate;
use std::path::PathBuf;
use std::process::Command;
use std::thread::sleep;
use std::time::{Duration, Instant};

const WIDE: usize = 320;
const TALL: usize = 180;
const FPS: i64 = 25;
/// The ball's middle in frame n is at START + n * SPEED.
const START: f64 = 60.0;
const SPEED: f64 = 8.0;
/// From this frame on it is another shot, with nothing but white.
const CUT: i64 = 15;
const FRAMES: i64 = 20;

fn ffmpeg() -> Option<String> {
    let bin = std::env::var("OBERON_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    Command::new(&bin).arg("-version").output().ok().filter(|o| o.status.success()).map(|_| bin)
}

fn rolling_ball(ffmpeg: &str, name: &str, format: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("oberon-test-between-{name}-{}.mkv", std::process::id()));
    let light =
        format!("if(lt(N,{CUT}),if(lt(hypot(X-{START}-{SPEED}*N,Y-90),20),235,60+20*sin(X/9)+20*sin(Y/7)),235)");
    let graph = format!("color=c=black:s={WIDE}x{TALL}:r={FPS},format=gray,geq=lum='{light}',format={format}");
    let ok = Command::new(ffmpeg)
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", &graph, "-frames:v", &FRAMES.to_string()])
        .args(["-c:v", "ffv1"])
        .arg(&path)
        .status()
        .unwrap()
        .success();
    assert!(ok, "could not make the test clip");
    path
}

fn config(ffmpeg: String, path: &std::path::Path, deep: bool) -> PlayerConfig {
    PlayerConfig {
        ffmpeg,
        path: path.to_str().unwrap().into(),
        width: WIDE as u32,
        height: TALL as u32,
        rate: Rate { num: FPS, den: 1 },
        has_video: true,
        has_audio: false,
        still: false,
        fine: true,
        deep,
        full_range: false,
        raw: false,
    }
}

/// How far right the middle of what is bright is, and how much there is of it. Deep pictures
/// are halves, whose highest byte says enough.
fn ball(data: &[u8], deep: bool) -> (f64, usize) {
    let bright = |k: usize| if deep { data[8 * k + 1] >= 0x3a } else { data[4 * k] > 190 };
    let found: Vec<usize> = (0..WIDE * TALL).filter(|&k| bright(k)).map(|k| k % WIDE).collect();
    (found.iter().sum::<usize>() as f64 / found.len().max(1) as f64, found.len())
}

/// Every picture for these times, waiting for each as an export does. None: the one before stays.
fn play(cfg: &PlayerConfig, times: &[f64]) -> Vec<Option<Vec<u8>>> {
    let mut player = Player::new(cfg.clone());
    player.start_smooth(times.to_vec()).unwrap();
    let began = Instant::now();
    let mut out = Vec::new();
    for &time in times {
        while !player.frame_ready(time + 1e-6) {
            assert!(began.elapsed() < Duration::from_secs(60), "stuck at {time}");
            sleep(Duration::from_millis(1));
        }
        out.push(player.frame_at(time + 1e-6).map(|f| f.data));
    }
    out
}

/// Quarters of frames, from frame `from` on.
fn quarters(from: f64, count: usize, way: f64) -> Vec<f64> {
    (0..count).map(|n| (from + way * n as f64 / 4.0) / FPS as f64).collect()
}

#[test]
fn a_ball_rolls_evenly_in_slow_motion() {
    let Some(bin) = ffmpeg() else { return eprintln!("FFmpeg not found, skipping") };
    for (deep, format) in [(false, "yuv444p"), (true, "yuv444p10le")] {
        let path = rolling_ball(&bin, format, format);
        let cfg = config(bin.clone(), &path, deep);
        for (times, way) in [(quarters(2.0, 33, 1.0), "on"), (quarters(12.0, 33, -1.0), "back")] {
            let pictures = play(&cfg, &times);
            for (time, picture) in times.iter().zip(&pictures) {
                let (x, much) = ball(picture.as_ref().expect("a picture for every moment"), deep);
                let right = START + SPEED * time * FPS as f64;
                assert!((x - right).abs() < 0.7, "{format} {way} at {time}: {x} should be {right}");
                assert!((1100..1400).contains(&much), "{format} {way} at {time}: {much} bright pixels");
            }
            // Paused there, it looks the same.
            let paused = exact_moment(&cfg, times[2] + 1e-6, &Stop::default()).unwrap().unwrap();
            assert!((ball(&paused.data, deep).0 - ball(pictures[2].as_ref().unwrap(), deep).0).abs() < 0.05);
        }
        let _ = std::fs::remove_file(&path);
    }
}

#[test]
fn filmed_frames_stay_as_they_are_and_shots_dont_mix() {
    let Some(bin) = ffmpeg() else { return eprintln!("FFmpeg not found, skipping") };
    let path = rolling_ball(&bin, "cut", "yuv444p");
    let cfg = config(bin, &path, false);
    let whole = |n: i64| exact_moment(&cfg, n as f64 / FPS as f64, &Stop::default()).unwrap().unwrap().data;
    let last = CUT - 1;
    let pictures = play(&cfg, &quarters(last as f64 - 1.0, 9, 1.0));
    let is = |n: usize, frame: i64| pictures[n].as_ref().unwrap() == &whole(frame);
    assert!(is(0, last - 1) && !is(2, last - 1));
    // The last frame of the shot stays until the next shot starts.
    assert!((4..8).all(|n| is(n, last)) && is(8, CUT));
    // Past the end, the last frame stays.
    let end = FRAMES as f64 - 1.0;
    let after = play(&cfg, &quarters(end, 6, 1.0));
    assert!(after.iter().flatten().all(|p| p == &whole(FRAMES - 1)) && after[0].is_some());
    // Fast parts of a ramp leave frames out.
    let ramp: Vec<f64> = [0.0, 3.0, 6.0, 7.0, 7.5, 8.0].map(|n| n / FPS as f64).into();
    for (time, picture) in ramp.iter().zip(play(&cfg, &ramp)) {
        assert!((ball(&picture.unwrap(), false).0 - START - SPEED * time * FPS as f64).abs() < 0.7);
    }
    let _ = std::fs::remove_file(&path);
}
