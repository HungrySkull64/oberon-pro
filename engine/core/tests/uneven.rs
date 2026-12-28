//! A clip with uneven gaps between its frames, as phones and screen recorders make: every
//! way of reading it must give the same picture for a number. Skipped without FFmpeg.

use oberon_core::exact::{exact_frame, Stop};
use oberon_core::player::{Player, PlayerConfig};
use oberon_core::time::Rate;
use std::process::Command;
use std::time::{Duration, Instant};

const SIZE: u32 = 32;

/// 4 s at about 50 fps. In part of it, every other frame is missing. Each is one gray,
/// lighter than the one before.
fn uneven_clip(ffmpeg: &str) -> std::path::PathBuf {
    let path = std::env::temp_dir().join(format!("oberon-test-uneven-{}.mp4", std::process::id()));
    let source =
        format!("color=c=black:s={SIZE}x{SIZE}:r=60:d=4,format=gray,geq=lum=N,select='not(lt(mod(n,37),9)*mod(n,2))'");
    let ok = Command::new(ffmpeg)
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", &source, "-fps_mode", "passthrough"])
        .args(["-c:v", "libx264", "-qp", "0", "-pix_fmt", "yuv444p", "-color_range", "pc"])
        .arg(&path)
        .status()
        .unwrap()
        .success();
    assert!(ok, "could not make the test clip");
    path
}

#[test]
fn a_number_is_the_same_picture_however_it_is_read() {
    let ffmpeg = std::env::var("OBERON_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    if Command::new(&ffmpeg).arg("-version").output().is_err() {
        eprintln!("FFmpeg not found, skipping");
        return;
    }
    let path = uneven_clip(&ffmpeg);
    let rate = Rate { num: 52, den: 1 };
    let cfg = PlayerConfig {
        ffmpeg,
        path: path.to_str().unwrap().into(),
        width: SIZE,
        height: SIZE,
        rate,
        has_video: true,
        has_audio: false,
        still: false,
        fine: false,
        deep: false,
        full_range: false,
        raw: false,
    };
    let exact: Vec<u8> = (40..70).map(|n| exact_frame(&cfg, n, &Stop::default()).unwrap().unwrap().data[0]).collect();
    for start in [0, 33, 40] {
        let mut player = Player::new(cfg.clone());
        player.start(rate.frame_seconds(start) + 1e-6).unwrap();
        let asked = Instant::now();
        for (n, gray) in (40..).zip(&exact) {
            let time = rate.frame_seconds(n) + 1e-6;
            while !player.frame_ready(time) {
                assert!(asked.elapsed() < Duration::from_secs(20), "no picture arrived");
                std::thread::sleep(Duration::from_millis(1));
            }
            let frame = player.frame_at(time).unwrap();
            assert_eq!((frame.index, frame.data[0]), (n, *gray), "read from {start}");
        }
    }
    let _ = std::fs::remove_file(path);
}
