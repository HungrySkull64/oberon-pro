# Third-party notices

Oberon Pro is Copyright (c) 2026 HungrySkullMedia and is licensed under the PolyForm Noncommercial License 1.0.0, with an additional permission for the videos you make with it (see [LICENSE](LICENSE)). That license does not apply to the third-party software below, which the Software is built on or bundles. Each component remains the property of its respective authors and is used under its own license.

| Component | Used for | License |
| --- | --- | --- |
| [Electron](https://github.com/electron/electron) (includes Chromium and Node.js) | App runtime | MIT (Electron); BSD-3-Clause and others (Chromium) |
| [FFmpeg](https://ffmpeg.org) (on Windows and Linux our own build with [yt-dlp's build tools](https://github.com/yt-dlp/FFmpeg-Builds), without the DVD and Blu-ray parts; [Martin Riedl's builds](https://ffmpeg.martin-riedl.de) on Mac) | Reading and decoding video and audio for playback, and writing exported files (with the x264, x265 and LAME encoders built into it, or the computer's own graphics driver). It is made from FFmpeg's unchanged source and included in the app (`resources/ffmpeg/`, with its license and a `SOURCE.txt` saying exactly which source it was built from). The engine runs it as a separate program. The matching FFmpeg source, and the scripts it was built with, are attached to every GitHub release. Those scripts give the address and exact version of every library built into it | GPL-3.0 (this build) |
| [FFmpeg libraries](https://github.com/electron/electron) (`ffmpeg.dll`, `libffmpeg.so` or `libffmpeg.dylib`; they come with Electron and are separate from the FFmpeg program above) | Sound and video in the app's window | LGPL-2.1 or later |
| [napi-rs](https://github.com/napi-rs/napi-rs) (`napi`, `napi-derive`, `napi-build`) | Connecting the Rust engine to the app | MIT |
| [regex](https://github.com/rust-lang/regex) | Reading FFmpeg's description of media files | MIT or Apache-2.0 |
| [Rust](https://www.rust-lang.org)'s standard library, and the smaller Rust parts listed in `licenses/Engine.txt` | Built into the engine | MIT, Apache-2.0, ISC or Unicode-3.0 |
| [Parakeet TDT-CTC 110M](https://huggingface.co/nvidia/parakeet-tdt_ctc-110m) by NVIDIA NeMo and Suno.ai | The speech model Touch up uses to find slips. It is included in the app (`resources/speech/`) and runs only on the user's computer. Converted to ONNX and made smaller (int8) by the sherpa-onnx project | CC BY 4.0 |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (`sherpa-onnx-node`) | Running the speech model. Has Kaldi's libraries, OpenFst, [Eigen](https://gitlab.com/libeigen/eigen) and others built into it, listed in `licenses/sherpa-onnx.txt` | Apache-2.0; Eigen is MPL-2.0 |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | Running the subject model (`onnxruntime-node`), and used by sherpa-onnx, included with each | MIT |
| [EdgeTAM](https://github.com/facebookresearch/EdgeTAM) by Meta | The model Isolate uses to find a subject and follow it. It is included in the app (`resources/subject/`) and runs only on the user's computer. Changed by HungrySkullMedia: converted to ONNX in half precision, as four graphs of fixed size (`scripts/subject-model/convert.py`) | Apache-2.0 |
| [DirectML](https://github.com/microsoft/DirectML) (Windows only, comes with ONNX Runtime) | Running the subject model on the graphics card | Microsoft Software License Terms |
| [DirectX Shader Compiler](https://github.com/microsoft/DirectXShaderCompiler) (Windows only, comes with ONNX Runtime) | The same | University of Illinois/NCSA |
| [NSIS](https://nsis.sourceforge.io) (Windows install wizard only) | Installing and removing the app | zlib/libpng |

Full license texts ship with the app in its folder: `Oberon-Pro-LICENSE.txt` (Oberon Pro itself), `FFmpeg-LICENSE.txt` and `FFmpeg-SOURCE.txt` (FFmpeg), `Speech-model-LICENSE.txt` (the speech model), `Subject-model-LICENSE.txt` (the subject model), `LICENSE` (Electron), `LICENSES.chromium.html` (Chromium and Electron's FFmpeg libraries), and the `licenses` folder (everything else). The small JavaScript packages in `resources/app/node_modules/` carry their own.

Each of those licenses applies only to its own component, not to Oberon Pro. The other way round, Oberon Pro's noncommercial license takes away none of the rights those licenses give you: you may, for example, use, change and share the included FFmpeg program under the GPL, for any purpose.
