# Wave Cut Pro

A free, fast desktop video editor for Windows, Mac and Linux. It starts as a lightweight timeline editor and quick clipper, with short-form vertical video as a first-class use case, and grows toward pro-grade editing. It shares its engine with [Driftwave Media Player](https://github.com/HungrySkull64/driftwave-media-player), so over time the two become one app that both plays and edits.

> Early days (step 2 of 4). Import, a media bin and real playback on the Rust engine work: smooth play with synced sound, frame-exact scrubbing and frame stepping, and phone clips shown upright. The timeline and export come next.

<p align="center"><img src="docs/screenshot.png" width="720" alt="Wave Cut Pro"></p>

## Plan for v1

1. **Foundation** (done): repo, license, Electron app and Rust engine module.
2. **Playback engine** (prototype done): smooth, frame-accurate playback and scrubbing on the Rust engine.
3. **Timeline:** multiple video and audio tracks, cut, split, trim, ripple, snapping, undo, waveforms, volume and fades, 16:9, 9:16 and 1:1 projects.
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

## Keys

| Key | Action |
| --- | --- |
| Space | Play / pause |
| L / K | Play / pause |
| ← / → | Previous / next frame |
| Shift+← / Shift+→ | Back / forward one second |
| Home / End | First / last frame |
| Ctrl+I | Import media |

`npm run check`, `npm run lint` and `npm test` must pass before every build; CI runs them with the Rust tests (`npm run test:engine`) on Windows, Linux and Mac, then packages the app for each.

To make a ready-to-run copy for your own computer: `npm run package`. It lands in `dist/` (on Windows, double-click `Wave Cut Pro.exe`).

## Download

Each CI run on GitHub builds Wave Cut Pro for Windows, Linux and Mac (unsigned). Unzip and run: on Windows, double-click **Wave Cut Pro.exe**. It isn't code-signed yet, so SmartScreen may say "Unknown publisher": click **More info → Run anyway**.

## License

Copyright (c) 2026 HungrySkull Media. [PolyForm Noncommercial 1.0.0](LICENSE), the same as Driftwave: free to use, study and change for any noncommercial purpose. Nobody may sell it. See also [DISCLAIMER.md](DISCLAIMER.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
