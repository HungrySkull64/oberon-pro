//! Picking an encoder on computers whose graphics card works, misbehaves or isn't
//! there (fake-card.sh plays the card). Skipped when FFmpeg isn't installed.
#![cfg(target_os = "linux")]

use std::process::Command;
use std::time::{Duration, Instant};
use wavecut_core::encoders::Encoder;
use wavecut_core::export::{ExportConfig, Format, Quality};
use wavecut_core::time::Rate;
use wavecut_core::trial::pick_encoder;

#[test]
fn a_card_is_used_only_when_it_passes() {
    let ff = std::env::var("WAVECUT_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    if !Command::new(&ff).arg("-version").output().is_ok_and(|o| o.status.success()) {
        eprintln!("FFmpeg not found, skipping");
        return;
    }
    let scratch = std::env::temp_dir().join(format!("wavecut-trial-{}.mp4", std::process::id()));
    let mut cfg = ExportConfig {
        ffmpeg: concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fake-card.sh").into(),
        output: "never-written.mp4".into(),
        format: Format::H264,
        quality: Quality::High,
        encoder: Encoder::Processor,
        deep: false,
        width: 320,
        height: 180,
        rate: Rate { num: 30000, den: 1001 },
        audio: Some("not-needed.f32".into()),
        audio_rate: 48000,
    };
    // Safe: the only test in this program, before any threads.
    unsafe { std::env::set_var("REAL_FFMPEG", &ff) };
    let mut pick = |card: &str, format| {
        cfg.deep = format == Format::Hevc;
        unsafe { std::env::set_var("FAKE_CARD", card) };
        cfg.format = format;
        pick_encoder(&cfg, scratch.to_str().unwrap())
    };
    assert_eq!(pick("good", Format::H264), Encoder::Nvidia);
    assert_eq!(pick("none", Format::H264), Encoder::Processor);
    assert_eq!(pick("colours", Format::H264), Encoder::Processor);
    assert_eq!(pick("good", Format::ProRes), Encoder::Processor, "cards don't make ProRes");
    assert_eq!(pick("good", Format::Hevc), Encoder::Nvidia);
    assert_eq!(pick("shallow", Format::Hevc), Encoder::Processor, "10 bits were asked for");
    let asked = Instant::now();
    assert_eq!(pick("stuck", Format::H264), Encoder::Processor);
    assert!(asked.elapsed() < Duration::from_secs(20), "a stuck driver is given up on");
    assert!(!scratch.exists(), "the trial cleans up");
}
