//! Running FFmpeg. For now the engine drives the FFmpeg program (the same one
//! Driftwave ships) through pipes; linking FFmpeg's libraries directly is a
//! later speed-up that won't change the code that uses this module.

use std::io;
use std::process::{Child, Command, Stdio};

/// Windows: don't open a console window.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
/// Windows: give way to everything else that is running.
#[cfg(windows)]
const BELOW_NORMAL_PRIORITY: u32 = 0x0000_4000;

/// A command for the FFmpeg program at `ffmpeg`, quiet and with no console window.
pub fn command(ffmpeg: &str) -> Command {
    let mut cmd = Command::new(ffmpeg);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    quiet(&mut cmd);
    cmd
}

/// Like `command`, for work done ahead of time, which must not slow the app down.
pub fn background_command(ffmpeg: &str) -> Command {
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let mut cmd = Command::new(ffmpeg);
        cmd.creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY);
        cmd
    };
    // `nice` turns into the program it starts, so stopping it stops FFmpeg.
    #[cfg(not(windows))]
    let mut cmd = {
        let mut cmd = Command::new("nice");
        cmd.args(["-n", "10", ffmpeg]);
        cmd
    };
    quiet(&mut cmd);
    cmd
}

fn quiet(cmd: &mut Command) {
    cmd.args(["-hide_banner", "-nostdin"]);
    cmd.stdin(Stdio::null());
}

/// Seconds as FFmpeg reads them, precise to the microsecond.
pub fn seconds_arg(t: f64) -> String {
    format!("{:.6}", t.max(0.0))
}

/// A running FFmpeg that is stopped when this is dropped.
pub struct Running(pub Child);

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

pub fn spawn(mut cmd: Command) -> io::Result<Running> {
    cmd.stdout(Stdio::piped()).stderr(Stdio::null());
    Ok(Running(cmd.spawn()?))
}
