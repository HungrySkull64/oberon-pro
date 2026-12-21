# Wave Cut Pro: v1 spec

The living version of this spec is a shared doc; this copy is kept in the repo for contributors.

## What it is

A free desktop video editor. It starts as a fast, slick, lightweight alternative to Premiere or DaVinci Resolve (a full timeline editor that also works as a quick clipper) and grows into pro-grade software. Short-form vertical video is a first-class use case. It shares one engine with the Driftwave media player, so over time the two become one app that both plays and edits.

## Principles

- **Fast first.** Smooth playback and scrubbing beat feature count. Every feature must keep the timeline responsive.
- **Slick.** Clean, modern UI with editor-grade keyboard shortcuts.
- **Short-form friendly.** 9:16 projects and social export presets are one click away.
- **Free forever.** PolyForm Noncommercial 1.0.0, the same license as Driftwave: anyone may use, study and modify it for free, and nobody may sell it.

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| App shell and UI | Electron with a web UI | Same shell as Driftwave, so both apps can share the engine and preview windows |
| Engine | Rust | Speed and memory safety for decoding, the timeline model, rendering and export; one native module shared with Driftwave |
| Media I/O | FFmpeg (LGPL build) | Reads and writes nearly every format and codec |
| Preview and effects | GPU via wgpu | Real-time preview, compositing and effects |
| Audio | cpal plus a Rust mixing graph | Low-latency playback, gain, fades, waveforms |

## v1 scope

1. **Import:** drag and drop video, audio and image files into a media bin and onto the timeline.
2. **Playback:** smooth, frame-accurate preview with scrubbing, J/K/L shuttle and frame stepping.
3. **Timeline:** multiple video and audio tracks; cut, split, trim, move, ripple delete; snapping; undo and redo.
4. **Audio:** waveforms, clip volume, fades in and out, track mute and solo.
5. **Projects:** presets for 16:9, 9:16 and 1:1 at common frame rates; save and reopen projects.
6. **Export:** MP4 (H.264 and AAC) with presets for YouTube, TikTok, Reels and Shorts, plus custom settings.

## Not in v1

- Effects, transitions, titles and color correction
- Keyframes and speed ramps
- Proxy media and hardware-accelerated encoding
- Auto captions
- Moving Driftwave onto the shared engine (v1 can already drive Driftwave's preview through its editor link)
- Plugins
