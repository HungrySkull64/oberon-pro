<p align="center"><img src="build/icon.png" width="128" alt="Oberon Pro logo"></p>

# Oberon Pro

A free, fast desktop video editor for Windows, Mac and Linux. It is easy to start with, made for short vertical videos as much as wide ones, and has spaces of their own for deeper color and sound work.

Everything runs on your own computer. There is no account, and none of your videos are sent anywhere, not even for captions or for following a person through a clip. The app is free, and its code is open for anyone to read.

<p align="center"><img src="docs/pictures/edit.webp" width="860" alt="Oberon Pro with a title over a video: effects at the left, the preview at the right, the timeline below"></p>

**On this page:** [Download](#download) · [Your first video](#your-first-video) · [Everything it does](#everything-it-does) · [Every effect and transition](#every-effect-and-transition) · [Shortcuts](#shortcuts) · [Good to know](#good-to-know) · [Driftwave](#together-with-driftwave) · [For developers](#how-its-built) · [License](#license)

## Download

Get the newest version from [Releases](https://github.com/HungrySkull64/oberon-pro/releases/latest).

- **Windows:** run **Oberon-Pro-Setup**. It shows the license, lets you choose any folder on any drive, and offers a desktop icon. If you'd rather not install anything, unzip the Windows zip and open **Oberon Pro.exe**.
- **Linux:** unzip the Linux zip and open `oberon-pro`.
- **Mac (Apple silicon):** unzip the Mac zip and open **Oberon Pro**.

It is not signed, so Windows and Mac may ask whether you trust it. On Windows choose **More info**, then **Run anyway**. On a Mac, allow it in System Settings under Privacy & Security.

A new version goes over the old one, WaveCut Pro included (the app's name before 1.1). Windows Settings › Apps removes it again. Your projects and settings stay either way.

## Your first video

1. On the start page, click **Create a new video**. The first time, the app offers a short look around.
2. Drop clips, music and pictures into **Media** at the bottom left, then drag them onto the timeline.
3. Cut with the Cut tool (**C**) and move things with the Select tool (**V**). **Q** and **W** trim a clip to the playhead and close the gap.
4. Drag an effect or a transition from **Effects** onto a clip or a cut, and change it in **Adjust**.
5. Press **T** for text, or **Captions** to have what is said written out.
6. Press **Export**, pick where the video is going, and wait for the bar.

Press `?` in the app to see every shortcut.

## Everything it does

### Start, save and pick up again

<p align="center"><img src="docs/pictures/start-page.webp" width="860" alt="The start page: create a new video, record yourself or open a project"></p>

- A **start page** with three choices, **Create a new video**, **Record yourself** and **Open a project**, and your last projects one click away. To see it again, click the project's name at the top.
- Projects save as `.oberon` files. Older `.wavecut` ones open too.
- A safety copy of unsaved work, offered back after a crash. If only the window crashes, the app offers to open it again with your work.
- If files have moved, the app says so and helps you find them. The rest of the edit plays on meanwhile.
- **Collect into one folder** copies a project with all its media to one place. Its copies of MP4, MOV, JPEG, PNG and WebP files no longer say where they were filmed.
- Projects don't have the full folder paths of your videos in them, so sharing one doesn't show the name you use on your computer.
- Landscape, vertical, square, portrait, classic and cinema shapes, or any size you type, with ready-made settings for TikTok, Reels, Shorts, YouTube and Instagram.

### Media

- Takes the usual video, sound and picture files: MP4, MOV, MKV, WebM, AVI, MTS, MP3, WAV, FLAC, M4A, PNG, JPG, WebP, GIF and more.
- Folders inside folders. Drop a whole folder and it stays one, and **Sort** files loose clips into Videos, Photos and Audio.
- Click a clip to look at it by itself, mark the part you want with **I** and **O**, then insert it (`,`) or overwrite with it (`.`).
- On Windows, the part that reads video and sound files is sealed off from your own files and the internet, so a file made to do harm has much less to reach.

### The timeline

- Up to 30 video and 30 audio tracks. Lock, hide, mute, solo, rename and resize them.
- Drag a clip past the last track and a new one is made for it. The tracks scroll along while you drag.
- Editing sound only? **▴ Video** puts the video tracks out of sight, and the sound tracks take the room.
- Sharp waveforms at every zoom, with left and right apart.
- **Select**, **Cut** and **Push** tools. A mark shows exactly which clips a cut will go through, and Push slides everything after the place you grab.
- Clips snap to edges, the playhead and markers, with a bright line at the catch.
- A video's sound sits on its own track, linked to the picture. Alt+click picks one half, and Ctrl+L unlinks them.
- Insert, Overwrite, Lift, Extract, markers, copy and paste, pasting only the effects, and undo for your edits.
- **Sequences:** one project can hold several timelines, each in its own tab with its own size. Place one inside another like any clip.

### Speed and slow motion

<p align="center"><img src="docs/pictures/slow-motion.webp" width="500" alt="The Speed window: a clip that slows down in the middle, with smooth slow motion turned on"></p>

- Play a clip from 0.1 to 10 times as fast, with voices keeping their pitch.
- **Changes on the way** slows a clip down or speeds it up inside itself, along points you drag.
- **Smooth slow motion** draws the pictures in between the ones you filmed, so slowed video doesn't stutter. It is on when you slow something down, and you can turn it off.
- **Play backwards** turns a clip round, with its sound.

### Preview

- Lands on the exact frame, follows the playhead while you drag it, and lets you hear the sound as you do.
- Plays at up to 5 times the speed, forwards (**L**) and backwards (**J**).
- Zoom in on the picture, go full screen, show guides, or save the picture you see.
- Heavy parts of the edit are prepared while you pause, and 4K videos get a smaller copy to preview from, so playback stays smooth. Exports always use your originals.
- **Speed check** times the app on your computer and picks the settings that suit it.

### Effects, transitions and keyframes

<p align="center"><img src="docs/pictures/transitions.webp" width="860" alt="A Wave Break between two clips: one washes over the other behind a line of foam"></p>

- 70 picture effects, 54 sound effects and 58 picture transitions. [All of them are listed below.](#every-effect-and-transition)
- Point at one and its tile shows what it does. Press ▶ on a sound effect to hear it before you add it.
- Ready-made settings to step through, and your own saved ones.
- **Steady** takes the shaking out of video filmed by hand. Right-click a clip and choose **Steady shaky footage**, then set how steady it should be and how far it may zoom in to hide the moving edges. The camera can also hold still, as if on a tripod.
- Nearly every picture effect can be blended, or kept to an oval, a box, one side of the picture or a shape you draw.
- Click a transition on the timeline to change its length, pace, colors, direction and more. Right-click it to swap it for another.

<p align="center"><img src="docs/pictures/keyframes.webp" width="860" alt="A twirl that changes over the clip, along a curve in the Adjust panel"></p>

- Effect settings can change over time with **keyframes**. Drag the curve and the preview follows, or right-click a setting for a ready-made move over the whole clip.

<p align="center"><img src="docs/pictures/drawn-shape.webp" width="860" alt="Everything turned black and white except a woman on a rooftop, inside a shape the magic wand drew around her"></p>

- **Draw a shape for an effect:** in the effect's **Blend & area**, set **Where** to **A drawn shape**, then click points around a sky, a window or a wall, or draw freely. Drag the points to change it, and use keyframes to move it.
- **Magic wand** wraps a shape around whatever you click, ready to adjust like one you drew.

### Text, shapes and captions

<p align="center"><img src="docs/pictures/captions.webp" width="860" alt="Captions made from speech in a vertical video, with the word being said lit up"></p>

- Text in any font on your computer, and shapes such as circles, stars, hearts, arrows and speech bubbles, with colors, gradients, outlines and see-through.
- Text or a shape can clip the video below it, or cut a hole in it.
- **Captions** writes down what is said. Correct the words in a list, style all captions at once, light up each word as it is said, leave out "um" and "uh", make each word pop or bounce, and open or save them as an `.srt` file.

### Style kits: your look in one click

<p align="center"><img src="docs/pictures/style-kits.webp" width="860" alt="The Style kits menu with three kept styles, and a title in the style of the one in use"></p>

- A **style kit** keeps your fonts, colors, caption style and color look together. Click the project's name and choose **Style kits…** to keep the style of an edit, then put it on any other project with one click.
- Words, places and title sizes stay as they are, and so do the colors of clips you graded by hand.
- New text, shapes and captions start in the kit's style, and its colors are one click away beside every color in **Adjust**.

### Touch up: tidy a talk in one go

<p align="center"><img src="docs/pictures/edit-by-words.webp" width="560" alt="Touch up, showing every word of a talk as text, with a slip crossed out and a sentence selected"></p>

- Select a clip and press **✦ Touch up** (Shift+T). It lists what it would cut: the loose start and end, long pauses, "um"s and sentences that were started again. Hear each one and untick what should stay.
- At the end it listens to the finished mix, turns down just the moments that are too loud, and shows where they were. That also catches several microphones that are only too loud together.
- **Every word** shows the talk as text. Select words, press Delete, and that part of the video goes with them.
- It can also clean up the voice, frame a small picture over a blurred copy of itself, and fade out at the end.
- What you get are ordinary clips and effects, so you can change all of it.

<p align="center"><img src="docs/pictures/podcast.webp" width="860" alt="A podcast after Touch up: each person has a track of their own, empty where they are not talking"></p>

- **Podcasts:** put each person on a track of their own, select them all and touch them up together. Recordings are lined up by their sound, cuts go through every track, the dead air on each person's track is cleared, and with several cameras the picture goes to whoever is talking.

### Isolate: no green screen needed

<p align="center"><img src="docs/pictures/isolate.webp" width="860" alt="A rabbit picked out of its background with one click, ready to be followed through the clip"></p>

- Press **Isolate** (Shift+I) and click a person or a thing. The app finds it in every frame.
- Make the rest see-through, blurred, black and white or one color. Add and take away parts by clicking, or paint them with a brush.
- If it goes wrong somewhere, **Correct it** there and it carries on from that frame.
- **Blur a face or a thing** hides it wherever it goes.
- **Stick to a subject** makes text or a shape move along with someone, and grow as they come closer.
- You can also keep only what is inside a shape or inside text.

### Reframe: from wide to vertical

<p align="center"><img src="docs/pictures/reframe.webp" width="860" alt="The same clip as a vertical video, with the rabbit kept in view"></p>

- Press **Reframe** (Shift+V) for a vertical, portrait, square or wide version in a tab of its own. The first one stays as it was.
- A calm camera keeps the subject in view, and finds it again after every cut. **Follow something else…** changes who it follows.

### Social media clips

<p align="center"><img src="docs/pictures/social-clip.webp" width="760" alt="Making a social media clip: four videos, a style, some words and a song, with a moving preview"></p>

- **New social media clip…** (Shift+C) makes a rough cut to start from. Pick clips, one of six styles, some words and a song, and it cuts the best moments to the beat.
- **Someone talking** keeps what is said instead, without the pauses, and adds captions.
- It opens as a sequence of its own, where you do the real edit.

### Color

<p align="center"><img src="docs/pictures/color.webp" width="860" alt="The Color space: looks, color wheels, scopes and the picture before and after"></p>

- Press **G** for a space made for color: your grade as a row of steps you can name, reorder and turn off.
- Color wheels, curves, **Color by Color**, and **Picked Color** for changing just one color you point at.
- **Balance** fixes a clip's colors, and **Match to…** gives it those of another clip.
- Ten ready-made looks shown on your own picture, your own saved ones, and look files (`.cube` LUTs). You can save a grade as one too.
- **Camera Log** reads flat footage from the big camera makers.
- Scopes, and before and after side by side.
- 10-bit video keeps its full depth, all the way into a 10-bit export.

### Sound

<p align="center"><img src="docs/pictures/sound.webp" width="860" alt="The Sound space: a song up close with a line on every beat, and the mixer below"></p>

- Press **D** for a space made for sound, with a **mixer** that has a level, a side and effects for every track. **Make way** turns music down while someone talks.
- See a sound up close, and cut, silence or fade any part of it. **Remove pauses** tightens up talking.
- **Rescue Recording** listens to a bad recording and sets itself up against noise, wind and hum. There is a separate tool for each problem too.
- **Pitches** shows what is in a recording from low to high. Draw a box around a beep or a cough and mend it, or take it out.
- **Smart Blend** mixes one song into the next with the beats in step. Or choose **Beat Blend**, **Bass Swap**, **Filter Sweep** or **Echo Out** yourself.
- **Loudness** measures the edit against what YouTube, podcasts or television ask for, and **Make it right** brings it there.
- A level meter beside the timeline, with a red light that stays on when the sound was too loud.

### Record yourself

- Press **● Record** (Shift+R) to record your voice, your camera or your screen, straight onto the timeline while the edit plays.
- Everything is off until you press **Turn on**, and off again as soon as you stop.

### Export

- Presets for TikTok, Reels and Shorts, for YouTube, for a small file and for a master copy.
- MP4 (H.264, HEVC or HEVC 10-bit), ProRes, or only the sound as MP3 or WAV. 720p up to 4K, from 23.976 to 60 frames a second.
- The whole timeline, or only the part between your In and Out marks.
- Uses your graphics card when it passes a quick check, and your processor when it doesn't.
- **Keep editing while it exports**, if your computer can handle it: tick the box in the Export window. The Export button then shows how far it is.
- Never replaces a file that is already there.

### Make it yours

- Drag a panel's tab to move it, drag borders to resize, and double-click a tab to fill the window.
- Eight ready-made layouts (Edit, Vertical, Simple, Cutting, Effects, Color, Gather and Sound), and your own saved ones.
- Larger text and calmer animations under **Accessibility…** in the project menu. Controls have names for screen readers.

## Every effect and transition

<details>
<summary><b>70 picture effects</b></summary>

| Group | What is in it |
| --- | --- |
| Frame | Transform, Opacity, Blend, Crop, Tilt 3D, Shadow & Outline, Cut to a shape, Isolate, Steady, Reframe, Blurred Backdrop |
| Blur & Glow | Blur a subject, Blur, Streak Blur, Glow, Sharpen, Rush, Lens Blur, Miniature |
| Color | Light, Color, Three Tone, Black & White, Invert, Levels, Flat Colors, Two Color, Color Swap, Keep One Color, Color Cycle, Color Wheels, Curves, Color by Color, Look File, Camera Log, Picked Color |
| Gradients | Gradient Map, Gradient Wash |
| Chromatics | Color Split, Prism |
| Cut Out | Green Screen, Brightness Cut |
| Distortion | Ripple, Bulge, Twirl, Mirror, Shake, Fisheye, Heat Haze, Ribbed Glass, Tunnel, Mosaic, Repeat, Slices |
| Texture | Film Grain, Vignette, Worn Tape, Flash, Light Leak, Halftone, LED Wall, Sketch, Paint |
| Oberon Originals | Drift, Undertow, Neon Reef, Signal Break, Shallows, Night Tide, Riptide |

</details>

<details>
<summary><b>54 sound effects</b></summary>

| Group | What is in it |
| --- | --- |
| Fix a recording | Rescue Recording, Noise Remover, Wind Remover, Less Room, Hum Remover, Click Remover, Spot Repair, Distortion Repair, Quiet Gaps, Soft S |
| Make it sound better | Voice Polish, Even Loudness, Leveler, Loud, Equalizer, Tone, Sparkle, Deep Bass |
| Volume & sides | Volume, Pan, Width, Vocal Cut |
| Rooms & echoes | Room, Echo, Bouncing Echo, Next Room |
| Change a voice | Pitch, Harmony, Robot, Voice Synth, Talking Box |
| Phones, radios & old gear | Phone Call, Speaker, Old Record, Drive, Bit Crush, Low & High Cut |
| Movement | Filter Sweep, Wah, Chorus, Phaser, Tremble, Tape Wobble, Orbit |
| On the beat | Pump, Chop, Stutter, Backwards Bits, Tape Stop |
| Oberon Originals | Submerge, Tide, Whirlpool, Siren Song, Shoreline |

</details>

<details>
<summary><b>58 picture transitions, and 6 for sound</b></summary>

| Group | What is in it |
| --- | --- |
| Fades and light | Dissolve, Through Black, Through White, Through a Color, Defocus, Camera Flash, Overexpose, Light Leak, Film Burn |
| Oberon Originals | Wave Break, Signal Break, Tape Skip, Meltdown, Scanner, Neon Lines, Flicker Cut, Sound Bars |
| Moves | Slide Over, Push, Whip, Zoom Through, Spin, Squeeze, Hard Shake, Film Roll, Sliding Doors, Strips, Pop In, Fall Away, Card Swap |
| Shapes and wipes | Wipe, Circle, Shape, Clock Sweep, Spiral, Blinds, Torn Paper |
| Patterns | Checkers, Honeycomb, Dot Screen, Speckle, Brush Strokes, Ink Bleed, Burn Through |
| Depth | Cube, Flip Over, Swing Open, Page Turn, Fly Past |
| Bends and blurs | Whirlpool, Water Ripple, Liquid, Kaleidoscope, Big Pixels, Bubble, Prism, Light Speed, Shatter |
| Between two sounds or songs | Crossfade, Smart Blend, Beat Blend, Bass Swap, Filter Sweep, Echo Out |

</details>

## Shortcuts

<details>
<summary><b>Show the shortcuts</b></summary>

| Key | Action |
| --- | --- |
| V / C / A | Select / Cut / Push tools |
| Space, K | Play or stop, stop |
| L / J | Play forwards / backwards; press again to go faster (hold K and tap them to step a frame) |
| ← / → (Shift: 5 frames) | Previous / next frame |
| ↑ / ↓, Home / End | Previous / next edit, start / end |
| I / O / X, Ctrl+Shift+X | Mark In / Out / clip, clear marks |
| M | Add a marker |
| `,` / `.` | Insert / overwrite with the clip picked in Media |
| `;` / `'` | Lift / extract the marked range |
| Q / W | Trim the clip's start / end to the playhead and close the gap |
| Ctrl+K, Ctrl+Shift+K | Cut at the playhead, on all tracks |
| Delete / Shift+Delete | Delete / delete and close the gap |
| T / U | Add text / a shape |
| Ctrl+D / Ctrl+Shift+D / Shift+D | Cross dissolve / audio crossfade / both |
| Ctrl+R | Speed of the selected clips |
| Shift+E, Ctrl+L | Turn a clip off or on, link or unlink picture and sound |
| Shift+T / Shift+I / Shift+V | Touch up / Isolate / Reframe |
| Shift+R / Shift+C | Record / new social media clip |
| Ctrl+N, Shift+N | New sequence, put the selected clips in one of their own |
| Ctrl+← / → | Previous / next keyframe |
| Ctrl+C / X / V, Ctrl+Alt+V | Copy / cut / paste, paste effects |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Alt+drag, Alt+click | Duplicate a clip, pick only its picture or its sound |
| Ctrl+drop | Drop from Media as an insert |
| G / D | Color space / Sound space, and back |
| B | Compare with the picture before grading |
| `=` / `-` / `\`, S, Shift+S | Zoom in / out / fit, snapping, sound while dragging the playhead |
| H, F | Fit the picture in the viewer, full screen |
| Shift+1 / 5 / 6 / 7 / 8 / 9 | Media / Adjust / Sound / Effects / Scopes / Captions panel |
| `` ` `` | Fill the window with the panel under the mouse |
| Ctrl+I / Ctrl+M | Import / export |
| Ctrl+S / Ctrl+O | Save / open a project |
| ? | Show every shortcut |

</details>

## Good to know

- Captions, Touch up's listening and **Someone talking** understand English only.
- Without a graphics card, 4K at 60 frames a second can stutter, and following a subject takes a while.
- Isolate finds single loose hairs hard, and subjects that look like what is behind them.
- Reframe follows one subject at a time.
- Steady takes out shaking, not the blur or the wobble that very fast shaking leaves in the picture itself.
- Smooth slow motion can smear where something moves very fast or passes close behind something else. It works on video, not on a whole sequence placed in another, and exporting it can take longer.
- A shape you draw for an effect doesn't follow a moving subject by itself. Move it with keyframes.
- The Mac version has had the least testing.

## Together with Driftwave

If you also have [Driftwave Media Player](https://github.com/HungrySkull64/driftwave-media-player), the two can hand files to each other. In Driftwave, turn on **Editor link** in ⚙ › App. In Oberon Pro, click the project's name and choose **Connect to Driftwave**. A **Driftwave** button appears at the top, with a teal dot once they have found each other.

- Watching something in Driftwave? Press the button and choose **Bring it in at this moment**. The file goes into Media and opens at the same spot, ready to mark.
- Right-click a clip in Media, in the preview or on the timeline and choose **Play in Driftwave** to watch the original file there.

It is off until you turn it on, stays on this computer, and each app works without the other.

## How it's built

| Part | What | Where |
| --- | --- | --- |
| App process | Electron, plain JavaScript (same as Driftwave) | `src/main.js`, `src/main/` |
| Editor window | Classic scripts loaded in order, sharing one scope | `src/index.html`, `src/app/` |
| Engine core | Rust, no Node or UI ties, shareable with Driftwave: probing, decoding ahead, exact frames, writing the finished video | `engine/core/` |
| Media I/O | The FFmpeg program (built from its unchanged source, without the DVD parts), driven through pipes | `engine/core/src/ffmpeg.rs` |
| Engine bindings | Rust to Node via napi-rs, loaded as `oberon_engine.node` | `engine/node/` |

The [code guide](docs/code-guide.md) has the map of the folders, the rules the code follows, and how to check that everything still works.

## Build and run

You need [Node.js 22](https://nodejs.org) and [Rust](https://rustup.rs). On Windows, Rust also needs the Visual Studio C++ Build Tools (rustup offers to install them).

```
npm install
npm run ffmpeg    # downloads an FFmpeg to try the app with (or put ffmpeg on your PATH)
npm run speech    # downloads the speech model into build/speech (Touch up uses it)
npm run engine    # builds the Rust engine (npm run engine:debug for a faster build)
npm start         # opens Oberon Pro
```

## License

**Oberon Pro is free for noncommercial use.** You also have added permission to make money from any video you produce with it, including on monetized channels and in paid work for clients. The software itself may not be sold.

The full terms are in [LICENSE](LICENSE): the PolyForm Noncommercial License 1.0.0, which also lets you study and change the software for any noncommercial purpose, with that added permission. Copyright (c) 2026 HungrySkullMedia. See also [DISCLAIMER.md](DISCLAIMER.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The videos in the pictures on this page are from [Big Buck Bunny](https://peach.blender.org) (© 2008 Blender Foundation, www.bigbuckbunny.org) and [Sintel](https://durian.blender.org) (© Blender Foundation, www.sintel.org), cropped and edited here, both under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
