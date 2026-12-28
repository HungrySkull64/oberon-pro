//! Starts FFmpeg sealed off for the app process, which can't do that by itself:
//! `oberon-reader ffmpeg.exe its words...`. FFmpeg gets this program's input and output,
//! and stops when it does. Only on Windows; elsewhere the app starts FFmpeg itself.
#![cfg_attr(windows, windows_subsystem = "windows")]

fn main() {
    std::process::exit(oberon_core::ffmpeg::read_here(std::env::args().skip(1)));
}
