//! Plays a generated clip through FFmpeg. Skipped when FFmpeg isn't installed.

use oberon_core::exact::{exact_frame, Stop};
use oberon_core::player::{Player, PlayerConfig};
use oberon_core::probe::probe;
use oberon_core::time::Rate;
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};

fn ffmpeg() -> Option<String> {
    let bin = std::env::var("OBERON_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    Command::new(&bin).arg("-version").output().ok().filter(|o| o.status.success()).map(|_| bin)
}

/// A 3 s, 25 fps, 320x180 clip whose frame number is burned into the colour of
/// the top-left pixel (red = frame * 3), with a 440 Hz tone.
fn clip(ffmpeg: &str, name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("oberon-test-{name}-{}.mp4", std::process::id()));
    let ok = Command::new(ffmpeg)
        .args([
            "-y",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=320x180:r=25:d=3,geq=r='if(lt(X,32)*lt(Y,32),N*3,0)':g=0:b=0",
        ])
        .args([
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=3",
            "-c:v",
            "libx264",
            "-qp",
            "0",
            "-g",
            "50",
            "-pix_fmt",
            "yuv444p",
            "-c:a",
            "aac",
            "-shortest",
        ])
        .arg(&path)
        .status()
        .unwrap()
        .success();
    assert!(ok, "could not make the test clip");
    path
}

fn red(frame: &[u8]) -> u8 {
    frame[(8 * 320 + 8) * 4]
}

#[test]
fn probe_exact_frames_and_playback() {
    let Some(ff) = ffmpeg() else {
        eprintln!("FFmpeg not found, skipping");
        return;
    };
    let path = clip(&ff, "playback");
    let info = probe(&ff, path.to_str().unwrap()).unwrap();
    let v = info.video.clone().unwrap();
    assert_eq!((v.width, v.height, v.rate.num, v.rate.den), (320, 180, 25, 1));
    assert!(info.audio.is_some());
    assert!((info.duration.unwrap() - 3.0).abs() < 0.1);

    let cfg = PlayerConfig {
        ffmpeg: ff.clone(),
        path: path.to_str().unwrap().into(),
        width: 320,
        height: 180,
        rate: v.rate,
        has_video: true,
        has_audio: true,
        still: false,
        fine: false,
        deep: false,
        full_range: false,
        raw: false,
    };

    // Exact frames, including ones between keyframes.
    for n in [0, 1, 7, 13, 24, 37] {
        let f = exact_frame(&cfg, n, &Stop::default()).unwrap().unwrap();
        assert_eq!(f.index, n);
        assert!((red(&f.data) as i32 - n as i32 * 3).abs() <= 2, "frame {n}: red {}", red(&f.data));
    }
    assert!(exact_frame(&cfg, 500, &Stop::default()).unwrap().is_none(), "past the end");
    let stopped = Stop::default();
    stopped.stop();
    assert!(exact_frame(&cfg, 20, &stopped).unwrap().is_none(), "no longer wanted");

    // Playback from 1 s: frames arrive in order and audio flows.
    let mut p = Player::new(cfg);
    p.start(1.0).unwrap();
    let t0 = Instant::now();
    while !p.video_ready() {
        assert!(t0.elapsed() < Duration::from_secs(10));
        std::thread::sleep(Duration::from_millis(5));
    }
    let first = p.frame_at(1.0).unwrap();
    assert_eq!(first.index, 25);
    assert!((red(&first.data) as i32 - 75).abs() <= 2);
    std::thread::sleep(Duration::from_millis(200));
    let later = p.frame_at(1.5).unwrap();
    assert_eq!(later.index, 37, "late frames are skipped");
    // Export's way: wait until each frame is certain, then every one is exact.
    let mut e = Player::new(PlayerConfig { has_audio: false, fine: true, ..p.config().clone() });
    e.start(0.4).unwrap();
    for n in 10..75 {
        let t = n as f64 / 25.0 + 1e-6;
        while !e.frame_ready(t) {
            assert!(t0.elapsed() < Duration::from_secs(20));
            std::thread::sleep(Duration::from_millis(1));
        }
        assert_eq!(e.frame_at(t).unwrap().index, n);
        assert!(e.frame_ready(t + 0.01) && e.frame_at(t + 0.01).is_none(), "the same frame again");
    }
    while !e.frame_ready(9.0) {
        std::thread::sleep(Duration::from_millis(1));
    }
    assert!(e.frame_at(9.0).is_none(), "holds the last frame past the end");
    let mut samples = 0;
    while samples < 48_000 && t0.elapsed() < Duration::from_secs(10) {
        samples += p.read_audio(96_000).len();
        std::thread::sleep(Duration::from_millis(5));
    }
    assert!(samples >= 48_000);
    // FFmpeg's test tone is at 1/8 volume: about 3 s of peaks near 0.125.
    let peaks = oberon_core::waveform::peaks(&ff, path.to_str().unwrap(), 100).unwrap();
    assert!((295..=305).contains(&peaks.len()), "{} peaks", peaks.len());
    assert!((0.1..0.15).contains(&peaks[100]), "peak {}", peaks[100]);
    let _ = std::fs::remove_file(path);
}

/// Every frame from last to first, across the stretches it is decoded in.
#[test]
fn plays_backwards() {
    let Some(ff) = ffmpeg() else {
        eprintln!("FFmpeg not found, skipping");
        return;
    };
    let path = clip(&ff, "backwards");
    let mut player = Player::new(PlayerConfig {
        ffmpeg: ff,
        path: path.to_string_lossy().into(),
        width: 320,
        height: 180,
        rate: Rate { num: 25, den: 1 },
        has_video: true,
        has_audio: false,
        still: false,
        fine: true,
        deep: false,
        full_range: false,
        raw: false,
    });
    let asked = Instant::now();
    let wait = |player: &mut Player, t: f64| {
        while !player.frame_ready(t) {
            assert!(asked.elapsed() < Duration::from_secs(20), "no picture arrived for {t}");
            std::thread::sleep(Duration::from_millis(1));
        }
    };
    // From a little past the clip's last frame, 74, which then holds.
    player.start_back(76.0 / 25.0 + 1e-6).unwrap();
    for n in (0..=76).rev() {
        let t = n as f64 / 25.0 + 1e-6;
        wait(&mut player, t);
        let f = player.frame_at(t).unwrap();
        assert_eq!(f.index, n);
        let shown = n.min(74) as i32;
        assert!((red(&f.data) as i32 - shown * 3).abs() <= 2, "frame {n}: red {}", red(&f.data));
        assert!(player.frame_ready(t) && player.frame_at(t).is_none(), "the same frame again");
    }
    // Skipping frames, as at a higher speed.
    player.start_back(2.0).unwrap();
    for n in [50, 41, 20, 3] {
        let t = n as f64 / 25.0;
        wait(&mut player, t);
        assert_eq!(player.frame_at(t).unwrap().index, n);
    }
    let _ = std::fs::remove_file(&path);
}

/// Some computers offer hardware decoding that then gives no pictures. Stood in
/// for here by an FFmpeg that fails whenever it is asked for it.
#[cfg(unix)]
#[test]
fn plays_when_hardware_decoding_fails() {
    use std::os::unix::fs::PermissionsExt;
    let Some(ff) = ffmpeg() else {
        eprintln!("FFmpeg not found, skipping");
        return;
    };
    let path = clip(&ff, "hardware");
    let broken = path.with_extension("sh");
    std::fs::write(&broken, format!("#!/bin/sh\ncase \"$*\" in *-hwaccel*) exit 1;; esac\nexec {ff} \"$@\"\n"))
        .unwrap();
    std::fs::set_permissions(&broken, std::fs::Permissions::from_mode(0o755)).unwrap();

    let mut player = Player::new(PlayerConfig {
        ffmpeg: broken.to_string_lossy().into(),
        path: path.to_string_lossy().into(),
        width: 320,
        height: 180,
        rate: Rate { num: 25, den: 1 },
        has_video: true,
        has_audio: false,
        still: false,
        fine: false,
        deep: false,
        full_range: false,
        raw: false,
    });
    player.start(1.0).unwrap();
    let asked = Instant::now();
    while !player.frame_ready(1.0) {
        assert!(asked.elapsed() < Duration::from_secs(20), "no picture arrived");
        std::thread::sleep(Duration::from_millis(5));
    }
    assert_eq!(player.frame_at(1.0).map(|f| f.index), Some(25));
    player.stop();
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(&broken);
}

/// An FFmpeg that is cut off (killed, or crashed) halfway: another goes on where it stopped,
/// so an export doesn't go on with a frozen picture or silence.
#[cfg(unix)]
#[test]
fn goes_on_when_ffmpeg_stops_halfway() {
    use std::os::unix::fs::PermissionsExt;
    let Some(ff) = ffmpeg() else {
        eprintln!("FFmpeg not found, skipping");
        return;
    };
    let path = clip(&ff, "halfway");
    let broken = path.with_extension("sh");
    let once = path.with_extension("once");
    let half_picture = 320 * 180 * 4 * 21 / 2;
    // The first time it gives ten and a half pictures (or that much sound), and fails.
    let script = format!(
        "#!/bin/sh\nif [ -e {once} ]; then exec {ff} \"$@\"; fi\ntouch {once}\n{ff} \"$@\" | head -c $SIZE\nexit 1\n",
        once = once.display()
    );
    let mut cfg = PlayerConfig {
        ffmpeg: broken.to_string_lossy().into(),
        path: path.to_string_lossy().into(),
        width: 320,
        height: 180,
        rate: Rate { num: 25, den: 1 },
        has_video: true,
        has_audio: false,
        still: false,
        fine: false,
        deep: false,
        full_range: false,
        raw: false,
    };
    let break_after = |bytes: usize| {
        let _ = std::fs::remove_file(&once);
        std::fs::write(&broken, script.replace("$SIZE", &bytes.to_string())).unwrap();
        std::fs::set_permissions(&broken, std::fs::Permissions::from_mode(0o755)).unwrap();
    };
    let asked = Instant::now();
    let in_time = || {
        assert!(asked.elapsed() < Duration::from_secs(40), "it doesn't go on");
        std::thread::sleep(Duration::from_millis(1));
    };

    for back in [false, true] {
        break_after(half_picture);
        let mut player = Player::new(cfg.clone());
        let mut order: Vec<i64> = (0..75).collect();
        if back {
            order.reverse();
            player.start_back(74.0 / 25.0 + 1e-6).unwrap();
        } else {
            player.start(0.0).unwrap();
        }
        for n in order {
            let t = n as f64 / 25.0 + 1e-6;
            while !player.frame_ready(t) {
                in_time();
            }
            let f = player.frame_at(t).unwrap_or_else(|| panic!("no frame {n}, back {back}"));
            assert_eq!(f.index, n);
            assert!((red(&f.data) as i32 - n as i32 * 3).abs() <= 2, "frame {n}: red {}", red(&f.data));
        }
        assert!(once.exists());
        if back {
            assert_eq!(player.picture_end(), None);
        } else {
            while !player.frame_ready(5.0) {
                in_time();
            }
            assert_eq!(player.picture_end(), Some(3.0), "where the file has no more");
        }
    }

    break_after(8 * 48000 + 4);
    (cfg.has_video, cfg.has_audio) = (false, true);
    let mut player = Player::new(cfg);
    player.start(0.0).unwrap();
    let mut sound = Vec::new();
    while !player.ended() {
        sound.extend(player.read_audio(48000));
        in_time();
    }
    let seconds = sound.len() as f64 / 96000.0;
    assert!((seconds - 3.0).abs() < 0.1, "{seconds} s of sound");
    for file in [path, broken, once] {
        let _ = std::fs::remove_file(&file);
    }
}
