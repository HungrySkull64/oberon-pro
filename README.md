# Wave Cut Pro

A free, fast desktop video editor for Windows, Mac and Linux. It starts as a lightweight timeline editor and quick clipper, with short-form vertical video as a first-class use case, and grows toward pro-grade editing. It shares its engine with [Driftwave Media Player](https://github.com/HungrySkull64/driftwave-media-player), so over time the two become one app that both plays and edits.

> Early days: this is the foundation (step 1 of 4). Import, a media bin and a simple preview work. Playback on the engine, the timeline and export come next.

<p align="center"><img src="docs/screenshot.png" width="720" alt="Wave Cut Pro"></p>

## Plan for v1

1. **Foundation** (done): repo, license, Electron app and Rust engine module.
2. **Playback engine:** smooth, frame-accurate playback and scrubbing on the Rust engine.
3. **Timeline:** multiple video and audio tracks, cut, split, trim, ripple, snapping, undo, waveforms, volume and fades, 16:9, 9:16 and 1:1 projects.
4. **Export:** MP4 with presets for YouTube, TikTok, Reels and Shorts.

See [docs/spec.md](docs/spec.md) for the full v1 scope.

## How it's built

| Part | What | Where |
| --- | --- | --- |
| App shell and UI | Electron, plain JavaScript (same as Driftwave) | `src/` |
| Engine core | Rust, no Node or UI ties, shareable with Driftwave | `engine/core/` |
| Engine bindings | Rust to Node via napi-rs, loaded as `wavecut_engine.node` | `engine/node/` |

## Build and run

You need [Node.js 22](https://nodejs.org) and [Rust](https://rustup.rs). On Windows, Rust also needs the Visual Studio C++ Build Tools (rustup offers to install them).

```
npm install
npm run engine    # builds the Rust engine (npm run engine:debug for a faster build)
npm start         # opens Wave Cut Pro
```

Tests: `npm test` (the app side, needs the engine built) and `npm run test:engine` (the Rust core).

## License

[PolyForm Noncommercial 1.0.0](LICENSE), the same as Driftwave: free to use, study and change for any noncommercial purpose. Nobody may sell it.
