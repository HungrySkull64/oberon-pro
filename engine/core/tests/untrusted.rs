//! Files that aren't what their name says. Skipped when FFmpeg isn't installed.

use oberon_core::ffmpeg;
use oberon_core::probe::probe;
use oberon_core::waveform::peaks;
use std::fs;
use std::io::Read;
use std::process::Command;

#[test]
fn a_file_cannot_make_the_engine_open_another() {
    let ff = std::env::var("OBERON_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
    if !Command::new(&ff).arg("-version").output().is_ok_and(|o| o.status.success()) {
        eprintln!("FFmpeg not found, skipping");
        return;
    }
    let dir = std::env::temp_dir().join(format!("oberon-test-untrusted-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    let at = |name: &str| dir.join(name).to_str().unwrap().to_string();
    let made = Command::new(&ff)
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=d=1", &at("private.wav")])
        .status()
        .unwrap();
    assert!(made.success());
    fs::write(at("list.mp4"), "ffconcat version 1.0\nfile private.wav\n").unwrap();
    let playlist = "#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nprivate.wav\n#EXT-X-ENDLIST\n";
    fs::write(at("playlist.m3u8"), playlist).unwrap();

    let own = probe(&ff, &at("private.wav"));
    let named = ["list.mp4", "playlist.m3u8"].map(|f| (probe(&ff, &at(f)), peaks(&ff, &at(f), 10)));
    let address = probe(&ff, &format!("concat:{}", at("private.wav")));
    let other = reads_another(&ff, &at("private.wav"), &at("private.wav"));
    let _ = fs::remove_dir_all(&dir);

    assert!(own.is_ok_and(|m| m.audio.is_some()), "a plain file still opens");
    for (info, sound) in named {
        assert!(info.is_err(), "{info:?}");
        assert!(sound.is_ok_and(|s| s.is_empty()));
    }
    assert!(address.is_err());
    // Even an FFmpeg that is made to try can't, where it is sealed off.
    assert_eq!(other, !cfg!(windows));
}

/// Whether FFmpeg, reading `file`, can get at `other` when told to.
fn reads_another(ff: &str, file: &str, other: &str) -> bool {
    let mut cmd = ffmpeg::command(ff);
    cmd.args(["-i", other, "-map", "0:a", "-f", "s16le", "pipe:1"]);
    // An FFmpeg needs a file to start; this one comes after the output, so it isn't read.
    ffmpeg::add_input(&mut cmd, file);
    let mut heard = Vec::new();
    ffmpeg::spawn(cmd).unwrap().take_output().unwrap().read_to_end(&mut heard).unwrap();
    !heard.is_empty()
}
