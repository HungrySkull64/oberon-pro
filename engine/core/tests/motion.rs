//! Finds how the camera moved in a generated clip whose movement is known. Skipped when
//! FFmpeg isn't installed.

use oberon_core::motion::{MotionConfig, MotionFinder, Step};
use oberon_core::time::Rate;
use std::path::PathBuf;
use std::process::Command;

const SHOT: usize = 30; // frames
const TALL: f64 = 360.0;

/// Where the picture is in frame n: right and down in pixels, and turned in radians.
fn place(n: usize) -> (f64, f64, f64) {
    let n = n as f64;
    (9.0 * (n * 0.9).sin() - n, 7.0 * (n * 1.3).cos(), 0.012 * (n * 0.8).sin())
}

/// Two shots of a pattern that is shaken, with a square going its own way over it.
fn shaky_clip(ffmpeg: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("oberon-test-motion-{}.mp4", std::process::id()));
    let shot = |seed: u32, out: &str| {
        format!(
            "color=gray:s=100x60:r=30:d=1,noise=alls=100:all_seed={seed},trim=end_frame=1,loop=-1:1,setpts=N/30/TB,\
             scale=4000:2400:flags=bicubic,rotate=0.012*sin(n*0.8):c=gray,\
             crop=2560:1440:720-4*(9*sin(n*0.9)-n):480-28*cos(n*1.3):exact=1,scale=640:360:flags=area,trim=end_frame={SHOT}[{out}]"
        )
    };
    let graph = format!(
        "{};{};[a][b]concat[ab];color=white:s=90x90:r=30:d=2[s];[ab][s]overlay=x=40+8*n:y=130:shortest=1,format=yuv420p",
        shot(1, "a"),
        shot(5, "b")
    );
    let ok = Command::new(ffmpeg)
        .args(["-y", "-loglevel", "error", "-filter_complex", &graph, "-c:v", "libx264", "-crf", "12"])
        .arg(&path)
        .status()
        .unwrap()
        .success();
    assert!(ok, "could not make the test clip");
    path
}

#[test]
fn finds_the_cameras_movement_and_the_cut() {
    let ffmpeg = std::env::var("OBERON_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    if Command::new(&ffmpeg).arg("-version").output().is_err() {
        eprintln!("FFmpeg not found, skipping");
        return;
    }
    let path = shaky_clip(&ffmpeg);
    let cfg = MotionConfig {
        ffmpeg,
        path: path.to_str().unwrap().into(),
        width: 640,
        height: 360,
        rate: Rate { num: 30, den: 1 },
        first: 0,
        end: 500,
    };
    let mut finder = MotionFinder::new(cfg.clone());
    let mut steps: Vec<Step> = Vec::new();
    loop {
        let more = finder.next_steps(7).unwrap();
        if more.is_empty() {
            break;
        }
        steps.extend(more);
    }
    let from_later = MotionFinder::new(MotionConfig { first: 10, end: 14, ..cfg }).next_steps(100).unwrap();
    let _ = std::fs::remove_file(&path);

    assert_eq!(steps.len(), 2 * SHOT);
    assert_eq!(steps[0], Step::default());
    let cuts: Vec<usize> = (0..steps.len()).filter(|&i| steps[i].cut).collect();
    assert_eq!(cuts, [SHOT]);
    for (i, s) in steps.iter().enumerate().filter(|(i, _)| i % SHOT > 0) {
        let (a, b) = (place(i % SHOT - 1), place(i % SHOT));
        let off = [(s.x - (b.0 - a.0) / TALL) * TALL, (s.y - (b.1 - a.1) / TALL) * TALL, (s.turn - (b.2 - a.2)) * TALL];
        // The generated clip itself is only shifted by quarters of a pixel.
        assert!(off.iter().all(|o| o.abs() < 0.35) && s.grow.abs() < 0.003, "frame {i}: off by {off:?}, {s:?}");
    }
    // Reading from a later frame on tells the same.
    assert_eq!(from_later.len(), 4);
    for (a, b) in from_later[1..].iter().zip(&steps[11..]) {
        assert!((a.x - b.x).abs() < 1e-6 && (a.y - b.y).abs() < 1e-6, "{a:?} {b:?}");
    }
}
