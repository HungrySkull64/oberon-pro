<p align="center"><img src="build/icon.png" width="128" alt="Wave Cut Pro logo"></p>

# Wave Cut Pro

A free, fast desktop video editor for Windows, Mac and Linux. It starts as a lightweight timeline editor and quick clipper, with short-form vertical video as a first-class use case, and grows toward pro-grade editing. It shares its engine with [Driftwave Media Player](https://github.com/HungrySkull64/driftwave-media-player), so over time the two become one app that both plays and edits.

> Early days (step 3 of 4). Import, preview, and a working timeline: drag clips on, move, trim, split, delete and ripple delete, with snapping and undo, and play the edit with mixed sound. Export comes next.

<p align="center"><img src="docs/screenshot.png" width="720" alt="Wave Cut Pro"></p>

## Plan for v1

1. **Foundation** (done): repo, license, Electron app and Rust engine module.
2. **Playback engine** (done): smooth, frame-accurate playback and scrubbing on the Rust engine.
3. **Timeline** (first version done): multiple video and audio tracks, cut, split, trim, ripple, snapping, undo, waveforms, volume and fades, 16:9, 9:16 and 1:1 projects.
4. **Export:** MP4 with presets for YouTube, TikTok, Reels and Shorts.

See [docs/spec.md](docs/spec.md) for the full v1 scope.

## How it's built

| Part | What | Where |
| --- | --- | --- |
| App process | Electron, plain JavaScript (same as Driftwave) | `src/main.js`, `src/main/` |
| Editor window | Classic scripts loaded in order, sharing one scope | `src/index.html`, `src/app/` |
| Engine core | Rust, no Node or UI ties, shareable with Driftwave: probing, decoding ahead, exact frames | `engine/core/` |
| Media I/O | The FFmpeg program (the same build Driftwave ships), driven through pipes | `engine/core/src/ffmpeg.rs` |
| Engine bindings | Rust to Node via napi-rs, loaded as `wavecut_engine.node` | `engine/node/` |

## Build and run

You need [Node.js 22](https://nodejs.org) and [Rust](https://rustup.rs). On Windows, Rust also needs the Visual Studio C++ Build Tools (rustup offers to install them).

```
npm install
npm run ffmpeg    # downloads FFmpeg into build/ffmpeg (or put ffmpeg on your PATH)
npm run engine    # builds the Rust engine (npm run engine:debug for a faster build)
npm start         # opens Wave Cut Pro
```

## How to edit

1. Drop clips, music and pictures into the media bin (or Ctrl+I).
2. Click one to preview it in the **Source** viewer.
3. Drag it down onto the timeline, or double-click it (or press E) to add it at the end.
4. Drag clips to move them, drag their edges to trim, and use the keys below. The **Timeline** viewer plays the edit.

## Keys

| Key | Action |
| --- | --- |
| Space, L / K | Play / pause |
| ← / → | Previous / next frame (Shift: one second) |
| Home / End | Start / end |
| Ctrl+K | Split at the playhead (selected clips, or everything under it) |
| Delete / Shift+Delete | Delete / ripple delete (closes the gap) |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Ctrl+A, Esc | Select all, select none |
| S | Snapping on / off |
| = / - / \ | Zoom in / out / fit (or Ctrl+scroll) |
| E | Add the selected media to the end of the timeline |
| Ctrl+I | Import media |

## Download

Each CI run on GitHub builds Wave Cut Pro for Windows, Linux and Mac (unsigned). Unzip and run: on Windows, double-click **Wave Cut Pro.exe**. It isn't code-signed yet, so SmartScreen may say "Unknown publisher": click **More info → Run anyway**.

## License

Copyright (c) 2026 HungrySkull Media. [PolyForm Noncommercial 1.0.0](LICENSE), the same as Driftwave: free to use, study and change for any noncommercial purpose. Nobody may sell it. See also [DISCLAIMER.md](DISCLAIMER.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
