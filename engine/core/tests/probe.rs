//! Finding out about real files. Skipped when FFmpeg isn't installed.

use oberon_core::probe::probe;
use std::path::PathBuf;
use std::process::Command;

fn ffmpeg() -> Option<String> {
    let bin = std::env::var("OBERON_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    Command::new(&bin).arg("-version").output().ok().filter(|o| o.status.success()).map(|_| bin)
}

fn temp(name: &str) -> PathBuf {
    std::env::temp_dir().join(format!("oberon-probe-{}-{name}", std::process::id()))
}

/// Web recorders write while they record, so they can't put the length at the start.
#[test]
fn measures_a_recording_that_does_not_tell_its_length() {
    let Some(ff) = ffmpeg() else {
        eprintln!("FFmpeg not found, skipping");
        return;
    };
    let path = temp("live.mkv");
    let ok = Command::new(&ff)
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=s=160x90:r=25:d=2.4"])
        .args(["-f", "lavfi", "-i", "sine=duration=2.4", "-c:v", "mjpeg", "-c:a", "aac"])
        .args(["-f", "matroska", "-live", "1"])
        .arg(&path)
        .status()
        .unwrap()
        .success();
    assert!(ok, "could not make the test clip");
    let info = probe(&ff, path.to_str().unwrap()).unwrap();
    assert!((info.duration.unwrap() - 2.4).abs() < 0.1, "{:?}", info.duration);
    let _ = std::fs::remove_file(&path);
}

#[test]
fn says_plainly_what_is_wrong() {
    let Some(ff) = ffmpeg() else {
        eprintln!("FFmpeg not found, skipping");
        return;
    };
    let why = |path: &PathBuf| probe(&ff, path.to_str().unwrap()).unwrap_err();
    assert!(why(&temp("gone.mp4")).contains("isn't there"));
    assert!(why(&std::env::temp_dir()).contains("folder") || cfg!(windows));
    let path = temp("bad.mp4");
    std::fs::write(&path, b"").unwrap();
    assert!(why(&path).contains("empty"));
    std::fs::write(&path, b"nothing that plays").unwrap();
    assert!(why(&path).contains("damaged"));
    let _ = std::fs::remove_file(&path);
}
