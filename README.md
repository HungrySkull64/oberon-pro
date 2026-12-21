<p align="center"><img src="build/icon.png" width="128" alt="Wave Cut Pro logo"></p>

# Wave Cut Pro

A free, fast desktop video editor for Windows, Mac and Linux. It starts as a lightweight timeline editor and quick clipper, with short-form vertical video as a first-class use case, and grows toward pro-grade editing. It shares its engine with [Driftwave Media Player](https://github.com/HungrySkull64/driftwave-media-player), so over time the two become one app that both plays and edits.

> Early days (step 3 of 4). Import, preview, and a working timeline with Premiere-style tools and shortcuts: Razor, Ripple Edit, Track Select, Insert and Overwrite, Lift and Extract, Q and W trims, audio waveforms, cross dissolves and fades, and Effect Controls for position, scale, rotation, opacity and volume. Export comes next.

<p align="center"><img src="docs/screenshot.png" width="720" alt="Wave Cut Pro"></p>

## Plan for v1

1. **Foundation** (done): repo, license, Electron app and Rust engine module.
2. **Playback engine** (done): smooth, frame-accurate playback and scrubbing on the Rust engine.
3. **Timeline** (second version done): multiple video and audio tracks, cut, split, trim, ripple, snapping, undo, waveforms, volume and fades, 16:9, 9:16 and 1:1 projects.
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

It works like Premiere Pro, with Premiere's default shortcuts.

1. Drop clips, music and pictures into the Media panel (or Ctrl+I).
2. Click one to open it in the **Source** viewer, mark In (I) and Out (O), then press `,` to insert or `.` to overwrite at the playhead. You can also drag it onto the timeline or double-click it.
3. Cut with the Razor (C) or Ctrl+K. Trim edges with the Selection tool (V), or roll the rest of the sequence along with the Ripple Edit tool (B). Q and W trim the clip under the playhead to it.
4. Ctrl+D adds a 1 second cross dissolve at the nearest edit (or a fade at the start and end). Shift+D adds one on video and sound.
5. Click a clip and open **Effect Controls** (Shift+5) to move, scale, rotate, fade or change its volume. Drag a value sideways to change it.
6. Press `?` in the app for the full list of shortcuts.

## Keys

| Key | Action |
| --- | --- |
| V / C / B / A / H | Selection / Razor / Ripple Edit / Track Select Forward / Hand |
| Space, K / L | Play / stop (hold K and tap J or L to step a frame; J reverse comes later) |
| ← / → (Shift: 5 frames) | Previous / next frame |
| ↑ / ↓, Home / End | Previous / next edit, start / end |
| I / O / X, Ctrl+Shift+X | Mark In / Out / clip, clear marks |
| `,` / `.` | Insert / Overwrite from the Source viewer |
| `;` / `'` | Lift / Extract the marked range |
| Q / W | Ripple trim the previous / next edit to the playhead |
| Ctrl+K, Ctrl+Shift+K | Cut at the playhead, on all tracks |
| Delete / Shift+Delete | Delete / ripple delete |
| Ctrl+D / Ctrl+Shift+D / Shift+D | Cross dissolve / audio crossfade / both |
| Shift+E, M | Enable or disable clip, add marker |
| Ctrl+C / X / V, Ctrl+Alt+V | Copy / cut / paste, paste effects |
| Alt+drag | Duplicate a clip |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| = / - / \, S | Zoom in / out / fit, snapping |
| Shift+1 / Shift+5 | Media / Effect Controls panel |

## Download

Each CI run on GitHub builds Wave Cut Pro for Windows, Linux and Mac (unsigned). Unzip and run: on Windows, double-click **Wave Cut Pro.exe**. It isn't code-signed yet, so SmartScreen may say "Unknown publisher": click **More info → Run anyway**.

## License

Copyright (c) 2026 HungrySkull Media. [PolyForm Noncommercial 1.0.0](LICENSE), the same as Driftwave: free to use, study and change for any noncommercial purpose. Nobody may sell it. See also [DISCLAIMER.md](DISCLAIMER.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
