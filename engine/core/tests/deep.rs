//! 10-bit video keeps its colors, exactly, from a file to the window and back into a
//! file. Skipped when FFmpeg isn't installed.

use oberon_core::encoders::Encoder;
use oberon_core::exact::{exact_frame, Stop};
use oberon_core::export::{ExportConfig, Exporter, Format, Quality};
use oberon_core::player::PlayerConfig;
use oberon_core::probe::probe;
use oberon_core::time::Rate;
use std::collections::HashSet;
use std::process::Command;

const W: u32 = 512;
const H: u32 = 64;

/// The colors of a row of halves, 0 to 1.
fn row(data: &[u8]) -> Vec<[f64; 4]> {
    let value = |b: &[u8]| {
        let bits = u16::from_le_bytes([b[0], b[1]]);
        let (power, part) = (i32::from(bits >> 10), f64::from(bits & 1023) / 1024.0);
        if power == 0 {
            part * 2f64.powi(-14)
        } else {
            (1.0 + part) * 2f64.powi(power - 15)
        }
    };
    let middle = &data[(H / 2 * W * 8) as usize..][..(W * 8) as usize];
    middle.chunks(8).map(|p| [value(p), value(&p[2..]), value(&p[4..]), value(&p[6..])]).collect()
}

fn picture(ff: &str, path: &str) -> Vec<[f64; 4]> {
    let v = probe(ff, path).unwrap().video.unwrap();
    assert!(v.depth >= 10, "{path}: {} bits", v.depth);
    let cfg = PlayerConfig {
        ffmpeg: ff.into(),
        path: path.into(),
        width: W,
        height: H,
        rate: v.rate,
        has_video: true,
        has_audio: false,
        still: false,
        fine: true,
        deep: true,
        full_range: v.full_range,
        raw: false,
    };
    row(&exact_frame(&cfg, 0, &Stop::default()).unwrap().unwrap().data)
}

#[test]
fn ten_bits_there_and_back() {
    let ff = std::env::var("OBERON_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    if !Command::new(&ff).arg("-version").output().is_ok_and(|o| o.status.success()) {
        eprintln!("FFmpeg not found, skipping");
        return;
    }
    let dir = std::env::temp_dir().join(format!("oberon-deep-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = |name: &str| dir.join(name).to_str().unwrap().to_string();

    // A soft sky, one more every two pixels, that ends in a band of black and one of white.
    for (range, black, reach) in [("tv", 64.0, 876.0), ("pc", 0.0, 1023.0)] {
        let sky = path(&format!("{range}.mp4"));
        let light = format!("if(lt(X,16),{black},if(lt(X,32),{black}+{reach},400+floor(X/2)))");
        let made = Command::new(&ff)
            .args(["-loglevel", "error", "-f", "lavfi", "-i"])
            .arg(format!("color=gray:s={W}x{H}:r=30:d=0.2,format=yuv444p10le,geq=lum='{light}':cb=512:cr=512"))
            .args(["-vf", &format!("setparams=range={range}:colorspace=bt709"), "-pix_fmt", "yuv444p10le"])
            .args(["-c:v", "libx264", "-qp", "0", &sky])
            .status();
        assert!(made.unwrap().success());
        let colors = picture(&ff, &sky);
        for (x, c) in colors.iter().enumerate().filter(|(x, _)| !(13..35).contains(x)) {
            let want = if x < 16 { 0.0 } else { (400.0 + (x / 2) as f64 - black) / reach };
            assert!(c[..3].iter().all(|v| (v - want).abs() < 0.0012), "{range} {x}: {c:?}, not {want}");
            assert_eq!(c[3], 1.0);
        }
        assert!((colors[24][1] - 1.0).abs() < 0.0012, "{range}: white is {:?}", colors[24]);
    }

    let sky: Vec<[f64; 4]> = picture(&ff, &path("tv.mp4"));
    let halves = |v: f64| if v < 1e-4 { [0, 0] } else { half(v) };
    let line: Vec<u8> = sky.iter().flatten().flat_map(|v| halves(*v)).collect();
    for (format, name) in [(Format::Hevc, "sky-hevc.mp4"), (Format::ProRes, "sky.mov")] {
        let mut e = Exporter::start(&ExportConfig {
            ffmpeg: ff.clone(),
            output: path(name),
            format,
            quality: Quality::Best,
            encoder: Encoder::Processor,
            deep: true,
            width: W,
            height: H,
            rate: Rate { num: 30, den: 1 },
            audio: None,
            audio_rate: 48000,
        })
        .unwrap();
        for _ in 0..6 {
            e.write(&line.repeat(H as usize)).unwrap();
        }
        e.finish().unwrap();
        let back = picture(&ff, &path(name));
        for (x, (got, want)) in back.iter().zip(&sky).enumerate().filter(|(x, _)| !(8..40).contains(x)) {
            assert!((0..3).all(|i| (got[i] - want[i]).abs() < 0.004), "{name} {x}: {got:?}, not {want:?}");
        }
        assert!((back[24][1] - 1.0).abs() < 0.003, "{name}: white is {:?}", back[24]);
        // 236 shades went in; 8 bits would leave about 60 of them.
        let shades: HashSet<u64> = back[40..].iter().map(|c| c[1].to_bits()).collect();
        assert!(shades.len() > 150, "{name}: only {} shades", shades.len());
    }
    let _ = std::fs::remove_dir_all(dir);
}

fn half(v: f64) -> [u8; 2] {
    let power = v.log2().floor();
    let part = ((v / power.exp2() - 1.0) * 1024.0).round() as u16;
    ((((power + 15.0) as u16) << 10) + part).to_le_bytes()
}
