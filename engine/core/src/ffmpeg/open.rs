//! Linux and Mac: FFmpeg is given its file opened, but isn't sealed off yet.

use super::{Reader, Wanted, STARTING};
use std::fs::File;
use std::io::{self, Read};
use std::process::{Child, Command, Stdio};

pub type Output = Box<dyn Read + Send>;

/// A running FFmpeg that is stopped when this is dropped.
pub struct Running {
    child: Child,
    output: Option<Output>,
}

impl Running {
    pub fn take_output(&mut self) -> Option<Output> {
        self.output.take()
    }

    /// Waits until it is done, and says whether it failed.
    pub fn went_wrong(&mut self) -> bool {
        !self.child.wait().is_ok_and(|status| status.success())
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub fn start(cmd: &Reader, file: File, wanted: Wanted) -> io::Result<Running> {
    // `nice` turns into the program it starts, so stopping it stops FFmpeg.
    let mut run = Command::new(if cmd.background { "nice" } else { &cmd.ffmpeg });
    if cmd.background {
        run.args(["-n", "10", &cmd.ffmpeg]);
    }
    run.args(&cmd.args).stdin(file);
    let _starting = STARTING.read().unwrap_or_else(|e| e.into_inner());
    if wanted == Wanted::Words {
        let mut child = run.stdout(Stdio::null()).stderr(Stdio::piped()).spawn()?;
        let output = child.stderr.take().map(|o| Box::new(o) as Output);
        return Ok(Running { child, output });
    }
    let mut child = run.stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
    let output = child.stdout.take().map(|o| Box::new(o) as Output);
    Ok(Running { child, output })
}

pub fn start_here(cmd: &Reader) -> io::Result<i32> {
    Ok(Command::new(&cmd.ffmpeg).args(&cmd.args).status()?.code().unwrap_or(1))
}
