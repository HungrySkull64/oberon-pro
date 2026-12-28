//! Writes real files through FFmpeg and reads them back. Skipped when FFmpeg isn't installed.

use oberon_core::encoders::Encoder;
use oberon_core::exact::{exact_frame, Stop};
use oberon_core::export::{ExportConfig, Exporter, Format, Quality};
use oberon_core::player::PlayerConfig;
use oberon_core::probe::probe;
use oberon_core::time::Rate;
use std::process::Command;

const W: u32 = 320;
const H: u32 = 180;

#[test]
fn every_format_reads_back() {
    let ff = std::env::var("OBERON_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    if !Command::new(&ff).arg("-version").output().is_ok_and(|o| o.status.success()) {
        eprintln!("FFmpeg not found, skipping");
        return;
    }
    let dir = std::env::temp_dir().join(format!("oberon-export-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let mix = dir.join("mix.f32");
    let tone: Vec<u8> =
        (0..48_000).flat_map(|i| [(i as f32 * 0.05).sin() * 0.3; 2]).flat_map(f32::to_le_bytes).collect();
    std::fs::write(&mix, tone).unwrap();

    for (format, name) in [
        (Format::H264, "a.mp4"),
        (Format::Hevc, "b.mp4"),
        (Format::ProRes, "c.mov"),
        (Format::Prepared, "p.mp4"),
        (Format::Mp3, "d.mp3"),
        (Format::Wav, "e.wav"),
    ] {
        let output = dir.join(name).to_str().unwrap().to_string();
        let mut e = Exporter::start(&ExportConfig {
            ffmpeg: ff.clone(),
            output: output.clone(),
            format,
            quality: Quality::Best,
            encoder: Encoder::Processor,
            deep: false,
            width: W,
            height: H,
            rate: Rate { num: 30, den: 1 },
            audio: Some(mix.to_str().unwrap().into()),
            audio_rate: 44100,
        })
        .unwrap();
        if format.has_video() {
            // Orange, getting brighter in red with every frame.
            for n in 0..30u8 {
                e.write(&[100 + n * 5, 80, 20, 255].repeat((W * H) as usize)).unwrap();
            }
        }
        e.finish().unwrap();
        let info = probe(&ff, &output).unwrap();
        assert!((info.duration.unwrap() - 1.0).abs() < 0.08, "{name}: {:?}", info.duration);
        assert_eq!(info.audio.map(|a| a.sample_rate), Some(44100), "{name}");
        assert_eq!(info.video.is_some(), format.has_video(), "{name}");
        let Some(v) = info.video else { continue };
        assert_eq!((v.width, v.height, v.rate.num), (W, H, 30), "{name}");
        // Frame 20 is still frame 20, and still the same colour.
        let cfg = PlayerConfig {
            ffmpeg: ff.clone(),
            path: output,
            width: W,
            height: H,
            rate: v.rate,
            has_video: true,
            has_audio: false,
            still: false,
            fine: true,
            deep: false,
            full_range: false,
            raw: false,
        };
        let px = exact_frame(&cfg, 20, &Stop::default()).unwrap().unwrap().data[(90 * 320 + 160) * 4..][..3].to_vec();
        for (got, want) in px.iter().zip([200u8, 80, 20]) {
            assert!(got.abs_diff(want) <= 4, "{name}: colour {px:?}");
        }
    }

    // A file that can't be written fails with FFmpeg's reason, not a hang.
    let mut e = Exporter::start(&ExportConfig {
        ffmpeg: ff,
        output: dir.join("missing").join("x.mp4").to_str().unwrap().into(),
        format: Format::H264,
        quality: Quality::High,
        encoder: Encoder::Processor,
        deep: false,
        width: W,
        height: H,
        rate: Rate { num: 30, den: 1 },
        audio: None,
        audio_rate: 48000,
    })
    .unwrap();
    let frame = vec![0u8; (W * H * 4) as usize];
    let failed = (0..200).find_map(|_| e.write(&frame).err()).or_else(|| e.finish().err()).unwrap();
    assert!(failed.to_string().contains("No such file"), "{failed}");
    let _ = std::fs::remove_dir_all(dir);
}
