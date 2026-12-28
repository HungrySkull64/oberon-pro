//! Running FFmpeg. The engine drives the FFmpeg program through pipes.
//!
//! A media file can come from anyone, and one made to do harm could use a flaw in FFmpeg.
//! So an FFmpeg that reads one is a `Reader`: it isn't told the file's name, but gets it
//! opened, and on Windows it runs sealed off (`sealed.rs`) and can reach nothing else.

use std::fs::File;
use std::io;
use std::process::{Child, Command, Stdio};
use std::sync::RwLock;

#[cfg(not(windows))]
mod open;
#[cfg(windows)]
mod sealed;

#[cfg(not(windows))]
use open as system;
#[cfg(windows)]
use sealed as system;

pub use system::{Output, Running};

/// Windows: don't open a console window.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// While a sealed FFmpeg starts, what it is given could leak into any other program that
/// starts at that moment, whose pipe then never ends. Readers start side by side; a writer alone.
static STARTING: RwLock<()> = RwLock::new(());

/// The kinds of file FFmpeg may open, by its own names. A file's name says little about
/// what is in it: one called `clip.mp4` can be a playlist that names other files or
/// web addresses. Only files that hold their own picture and sound are on this list.
pub const FORMATS: &str = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,asf,flv,live_flv,kux,mpeg,mpegts,mpegvideo,\
m4v,h264,hevc,vc1,av1,obu,ivf,dv,mxf,gxf,nut,rm,wtv,mjpeg,mp3,wav,w64,aiff,flac,ogg,aac,loas,ac3,eac3,dts,dtshd,\
truehd,mlp,caf,amr,au,ape,wv,tta,tak,mpc,mpc8,xwma,dsf,image2,png_pipe,apng,jpeg_pipe,jpeg_mpf,jpegls_pipe,j2k_pipe,\
jpegxl_pipe,jpegxl_anim,gif,gif_pipe,webp_pipe,webp_anim,bmp_pipe,tiff_pipe,qoi_pipe,psd_pipe,ico,iamf";

/// What comes out of a `Reader`; the rest is thrown away.
#[derive(Clone, Copy, PartialEq)]
pub enum Wanted {
    Pictures,
    /// What FFmpeg says about the file.
    Words,
}

/// An FFmpeg that will read one media file.
pub struct Reader {
    ffmpeg: String,
    args: Vec<String>,
    file: Option<String>,
    background: bool,
}

/// A reader with the FFmpeg program at `ffmpeg`, quiet and with no console window.
pub fn command(ffmpeg: &str) -> Reader {
    let args = ["-hide_banner", "-nostdin"].map(String::from).to_vec();
    Reader { ffmpeg: ffmpeg.into(), args, file: None, background: false }
}

/// Like `command`, for work done ahead of time, which must not slow the app down.
pub fn background_command(ffmpeg: &str) -> Reader {
    Reader { background: true, ..command(ffmpeg) }
}

impl Reader {
    pub fn args<S: AsRef<str>>(&mut self, args: impl IntoIterator<Item = S>) -> &mut Reader {
        self.args.extend(args.into_iter().map(|a| a.as_ref().to_string()));
        self
    }

    fn start(&self, wanted: Wanted) -> io::Result<Running> {
        let missing = || io::Error::new(io::ErrorKind::InvalidInput, "there is no file to read");
        let file = File::open(self.file.as_ref().ok_or_else(missing)?)?;
        system::start(self, file, wanted)
    }
}

/// Adds a media file as the input: nothing but that file is read, whatever it says
/// inside. Options for reading it go before this.
pub fn add_input(cmd: &mut Reader, path: &str) {
    // `fd:` is the file FFmpeg is started with, in the place of what is typed.
    cmd.args(["-protocol_whitelist", "fd", "-format_whitelist", FORMATS, "-i", "fd:"]);
    cmd.file = Some(path.into());
}

/// Seconds as FFmpeg reads them, precise to the microsecond.
pub fn seconds_arg(t: f64) -> String {
    format!("{:.6}", t.max(0.0))
}

/// Starts reading. What it makes comes from `take_output`.
pub fn spawn(cmd: Reader) -> io::Result<Running> {
    cmd.start(Wanted::Pictures)
}

/// Starts reading, for what FFmpeg says about the file.
pub fn describe(cmd: Reader) -> io::Result<Running> {
    cmd.start(Wanted::Words)
}

/// Runs FFmpeg with these words in this program's place, and gives its exit code.
pub fn read_here(mut words: impl Iterator<Item = String>) -> i32 {
    let ffmpeg = words.next().unwrap_or_default();
    let cmd = Reader { ffmpeg, args: words.collect(), file: None, background: false };
    system::start_here(&cmd).unwrap_or(1)
}

/// An FFmpeg that makes a file out of the app's own pictures and sound, and so reads
/// nothing from anyone else. It is stopped when this is dropped.
pub struct Writing(pub Child);

impl Writing {
    pub fn start(ffmpeg: &str, args: &[String], pictures: bool) -> io::Result<Writing> {
        let mut cmd = Command::new(ffmpeg);
        #[cfg(windows)]
        std::os::windows::process::CommandExt::creation_flags(&mut cmd, CREATE_NO_WINDOW);
        cmd.args(["-hide_banner", "-nostdin"]).args(args);
        cmd.stdin(if pictures { Stdio::piped() } else { Stdio::null() });
        cmd.stdout(Stdio::null()).stderr(Stdio::piped());
        let _alone = STARTING.write().unwrap_or_else(|e| e.into_inner());
        Ok(Writing(cmd.spawn()?))
    }
}

impl Drop for Writing {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}
