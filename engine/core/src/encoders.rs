//! What turns the pictures into H.264 or HEVC: the processor, which always works,
//! or the graphics card's own encoder, which is faster. A card is only used after
//! it has passed a short trial (`trial.rs`), as what it can do depends on
//! the model and its driver.

use crate::export::{Format, Quality};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Encoder {
    Processor,
    Nvidia,
    Intel,
    Amd,
    Apple,
}

impl Encoder {
    /// The graphics cards this kind of computer may have, best first.
    pub fn cards() -> &'static [Encoder] {
        if cfg!(windows) {
            &[Encoder::Nvidia, Encoder::Amd, Encoder::Intel]
        } else if cfg!(target_os = "macos") {
            &[Encoder::Apple]
        } else {
            &[Encoder::Nvidia, Encoder::Intel]
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Encoder::Processor => "processor",
            Encoder::Nvidia => "nvidia",
            Encoder::Intel => "intel",
            Encoder::Amd => "amd",
            Encoder::Apple => "apple",
        }
    }

    pub fn parse(name: &str) -> Option<Encoder> {
        use Encoder::*;
        [Processor, Nvidia, Intel, Amd, Apple].into_iter().find(|e| e.name() == name)
    }

    /// The pixel layout it takes.
    pub fn pixels(self, deep: bool) -> &'static str {
        match self {
            Encoder::Processor if deep => "yuv420p10le",
            _ if deep => "p010le",
            Encoder::Processor | Encoder::Nvidia => "yuv420p",
            Encoder::Intel | Encoder::Amd | Encoder::Apple => "nv12",
        }
    }

    /// FFmpeg's settings for it. Each aims at an even quality rather than a size, at
    /// about the same look; the cards need somewhat bigger files for it.
    pub fn args(self, format: Format, quality: Quality, deep: bool) -> Vec<&'static str> {
        let mut args = self.quality_args(format, quality);
        if deep {
            args.extend(["-profile:v", "main10"]);
        }
        if deep && self == Encoder::Amd {
            args.extend(["-bitdepth", "10"]);
        }
        args
    }

    fn quality_args(self, format: Format, quality: Quality) -> Vec<&'static str> {
        let hevc = format == Format::Hevc;
        match self {
            Encoder::Processor if hevc => {
                let crf = quality.pick("28", "22", "18");
                vec!["-c:v", "libx265", "-preset", "fast", "-crf", crf, "-x265-params", "log-level=error"]
            }
            Encoder::Processor => {
                let (preset, crf) = quality.pick(("medium", "25"), ("fast", "19"), ("medium", "15"));
                vec!["-c:v", "libx264", "-preset", preset, "-crf", crf]
            }
            Encoder::Nvidia => {
                let (name, cq) = if hevc {
                    ("hevc_nvenc", quality.pick("31", "25", "20"))
                } else {
                    ("h264_nvenc", quality.pick("28", "22", "17"))
                };
                vec![
                    "-c:v",
                    name,
                    "-preset",
                    "p5",
                    "-tune",
                    "hq",
                    "-rc",
                    "vbr",
                    "-cq",
                    cq,
                    "-b:v",
                    "0",
                    "-spatial-aq",
                    "1",
                ]
            }
            Encoder::Intel => {
                let (name, level) = if hevc {
                    ("hevc_qsv", quality.pick("29", "23", "18"))
                } else {
                    ("h264_qsv", quality.pick("27", "21", "16"))
                };
                vec!["-c:v", name, "-preset", "medium", "-global_quality", level]
            }
            Encoder::Amd => {
                let (name, qp) = if hevc {
                    ("hevc_amf", quality.pick("29", "23", "18"))
                } else {
                    ("h264_amf", quality.pick("27", "21", "16"))
                };
                vec![
                    "-c:v",
                    name,
                    "-usage",
                    "transcoding",
                    "-quality",
                    "quality",
                    "-rc",
                    "cqp",
                    "-qp_i",
                    qp,
                    "-qp_p",
                    qp,
                ]
            }
            Encoder::Apple => {
                let name = if hevc { "hevc_videotoolbox" } else { "h264_videotoolbox" };
                vec!["-c:v", name, "-q:v", quality.pick("45", "65", "80")]
            }
        }
    }
}
