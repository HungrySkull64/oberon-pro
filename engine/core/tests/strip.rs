//! Makes the small pictures for scrubbing from a generated clip. Skipped when
//! FFmpeg isn't installed.

use std::process::Command;
use wavecut_core::strip::{strip, StripConfig};
use wavecut_core::time::Rate;

#[test]
fn pictures_start_at_the_frame_asked_for() {
    let ff = std::env::var("WAVECUT_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    if !Command::new(&ff).arg("-version").output().is_ok_and(|o| o.status.success()) {
        eprintln!("FFmpeg not found, skipping");
        return;
    }
    let path = std::env::temp_dir().join(format!("wavecut-test-strip-{}.mkv", std::process::id()));
    // 2 s at 25 fps, each frame a shade brighter than the last.
    let made = Command::new(&ff)
        .args([
            "-y",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=320x180:r=25:d=2,geq=lum=16+N*4:cb=128:cr=128",
        ])
        .args(["-c:v", "libx264", "-qp", "0", "-g", "50"])
        .arg(&path)
        .status()
        .unwrap();
    assert!(made.success(), "could not make the test clip");
    let cfg = |first, count| StripConfig {
        ffmpeg: ff.clone(),
        path: path.to_string_lossy().into(),
        rate: Rate { num: 25, den: 1 },
        first,
        count,
        rough: false,
    };

    let shades =
        |first, count| -> Vec<f32> { strip(&cfg(first, count)).unwrap().iter().map(|jpeg| shade(&ff, jpeg)).collect() };
    let got = shades(30, 5);
    assert_eq!(got.len(), 5);
    for (i, shade) in got.iter().enumerate() {
        // Video black to white is 16 to 235.
        let want = (30 + i) as f32 * 4.0 * 255.0 / 219.0;
        // The frame before or after is 4.7 away.
        assert!((shade - want).abs() < 2.3, "picture {i}: {shade}, not {want}");
    }
    assert_eq!(shades(45, 50).len(), 5, "stops at the clip's end");
    assert!(shades(500, 5).is_empty(), "past the end");
    // Keyframes are 50 frames apart here, so the one before frame 30 is the first.
    let rough = strip(&StripConfig { rough: true, ..cfg(30, 1) }).unwrap();
    assert_eq!(rough.len(), 1);
    assert!(shade(&ff, &rough[0]) < 2.3, "the keyframe");
    let _ = std::fs::remove_file(path);
}

/// How bright the middle of a JPEG is, 0 to 255.
fn shade(ffmpeg: &str, jpeg: &[u8]) -> f32 {
    use std::io::Write;
    use std::process::Stdio;
    let mut p = Command::new(ffmpeg)
        .args(["-loglevel", "error", "-f", "mjpeg", "-i", "pipe:0", "-vf", "crop=16:16,format=rgb24"])
        .args(["-f", "rawvideo", "pipe:1"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    p.stdin.take().unwrap().write_all(jpeg).unwrap();
    let out = p.wait_with_output().unwrap().stdout;
    assert!(!out.is_empty(), "not a picture");
    out.iter().map(|&b| b as f32).sum::<f32>() / out.len() as f32
}
