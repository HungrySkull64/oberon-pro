<p align="center"><img src="build/icon.png" width="128" alt="Oberon Pro logo"></p>

# Oberon Pro

Oberon Pro is a free, fast desktop video editor for Windows, Mac and Linux. Easy to start with, with short-form vertical video as a first-class use case, and with spaces of their own for deeper color and sound work. It shares its engine with [Driftwave Media Player](https://github.com/HungrySkull64/driftwave-media-player), so over time the two become one app that both plays and edits.

> Version 1.2. Import, preview, export to MP4, 10-bit HEVC, ProRes, MP3 or WAV, and a working timeline with a shortcut for everything: Select, Cut and Push tools, magnetic snapping, Insert and Overwrite, Lift and Extract, Q and W trims, audio waveforms, and an Effects panel with color, gradient, chromatic, blur, distortion, texture and sound effects plus transitions, added to clips by drag or double-click. Text and shapes are layers of their own, with colors, gradients and transparency, and can clip or cut a hole in the video below them. Speech turns into captions, on your own computer, that you can correct in a list and style all at once, with each word lit as it is said. Sound has a space of its own: a mixer with levels and effects for every track, loudness measured against what each platform asks for, and a view of the pitches in a recording where single noises can be mended. A project can hold several sequences, each in its own tab with its own size and undo, and one can be placed inside another like any clip. A person or a thing can be isolated without a green screen: click it, and it is followed through the clip, on your own computer. Text and shapes can stick to it and move along, and a face or a number plate can stay blurred wherever it goes. Every effect setting can be keyframed over the clip and limited to part of the picture, every effect has ready-made settings plus your own saved ones, and sound effects can be heard before you add them. Projects save to `.oberon` files (older `.wavecut` ones open too), with a safety copy of unsaved work in case of a crash. A project can be collected with all its media into one folder, and Windows opens projects with a double-click (without the install wizard, turn that on in the project menu).

<p align="center"><img src="docs/screenshot.png" width="720" alt="Oberon Pro"></p>

## Download

Get the newest version from [Releases](https://github.com/HungrySkull64/oberon-pro/releases/latest). On Windows, run **Oberon-Pro-Setup**: it shows the license, lets you choose any folder on any drive, and offers a desktop icon. A new version goes over the old one, WaveCut Pro included, and Windows Settings › Apps removes it again; your projects and settings stay either way. If you'd rather not install anything, unzip the Windows zip and open **Oberon Pro.exe**. On a Mac, unzip and open **Oberon Pro**; on Linux, unzip and open `oberon-pro`. It is not signed, so Windows and Mac may ask whether you trust it: on Windows choose **More info**, then **Run anyway**; on a Mac, allow it in System Settings under Privacy & Security.

Its code is open for anyone to read. **Oberon Pro is free for noncommercial use.** You also have added permission to make money from any video you produce with it, including on monetized channels and in paid work for clients. The software itself may not be sold. See [LICENSE](LICENSE). What version 1 set out to do is in [docs/spec.md](docs/spec.md).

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

## How to edit

The app opens on a start page: **Create a new video**, **Record yourself**, **Open a project**, or pick up one of your last projects with a click. The first time ever, it also offers a short look around. To see the page again, click the project's name at the top and choose **Start page**.

Everything happens on one timeline, by mouse or by keyboard. Press `?` to see every shortcut.

1. Drop clips, music and pictures into **Media** at the bottom left (or Ctrl+I). Drop a whole folder and it stays a folder. **+ Folder** makes your own, and **Sort** files loose clips into Videos, Photos and Audio.
2. Click one to look at it in the preview, mark In (I) and Out (O), then press `,` to insert or `.` to overwrite at the playhead. **Back to the edit** (Esc) shows your edit again. You can also drag it onto the timeline or double-click it.
   A video with sound goes on as two linked clips: the picture on a video track and its sound on the audio track below (V1 with A1, V2 with A2). They move, trim, cut and delete together. Alt+click picks one half alone. To separate them, right-click either one and choose **Unlink picture and sound** (the first item), or press Ctrl+L or the Unlink button.
3. Cut with the Cut tool (C) or Ctrl+K. The Cut tool cuts the clip you click and its linked half; hold Alt to cut only that layer, or Shift to cut every track. A mark shows exactly which clips a click will cut. Right-click a clip for everything else you can do with it, and drag a box on empty space to pick several clips. Move clips and trim their edges with the Select tool (V); they snap to edges, the playhead and markers, and a bright line shows the snap. The Push tool (A) grabs everything from where you click onwards and slides it. Q and W trim the clip under the playhead to it. Hold Ctrl while dropping from Media to insert instead of overwrite.
4. Ctrl+D adds a 1 second cross dissolve at the nearest edit (or a fade at the start and end). Shift+D adds one on video and sound.
5. Scroll on the picture to zoom in, drag to look around, double-click (or H) to fit.
6. Click a clip and use the **Adjust** panel (Shift+5) to move, scale, rotate, fade or change its volume. Drag a value sideways to change it.
7. To grade, add **Color Wheels** (Effects > Video > Color). **Balance** fixes a clip's colors and **Match to…** gives it those of another clip; then drag the wheels to taste. **Curves** and **Color by Color** are drawn by hand, and **Look File** opens a LUT (`.cube`). **Reset** undoes a balance, and **Reset color** in the Color space puts back the colors the clip was shot with. For more, press **G** or click **Color** beside Adjust: the **Color** space has your grade as a row of steps you can name, reorder and turn off, a library of looks shown on your own picture, larger wheels and the **Scopes**. **B** compares before and after, **Picked Color** changes only a color you point at, **Camera Log** reads flat footage from the big camera makers, and the Grade menu uses a grade on other clips or saves it as a `.cube`. G, or **Back to editing** at the top left, brings you back, and the panels stay where they are both ways. 10-bit video keeps its full depth through all of this, so skies stay smooth; export it as **HEVC 10-bit** or **ProRes** to keep that in the file.
8. For a transition, drag one from Effects > Transitions onto a cut, or onto the start or end of a clip. There are 57, from plain fades to a **Wave Break**, and pointing at one plays it. Click it on the timeline to change it in Adjust: its length and pace, its ready-made settings (step through them with the arrows), and controls of its own such as colors, edges, direction and motion blur. **Save these settings as…** keeps yours for every project. Right-click it to swap it for another.
9. For music and voices, double-click a sound on the timeline to open it big in the **Sound** panel (Shift+6). Drag across it to pick a part, then cut it out, keep only it, silence it, fade it, or drag **Volume** up and down. Space plays the part, and **Remove pauses** tightens up talking. The song's tempo shows at the right, with a line on each beat to snap to.
10. To mix two songs, put one after the other and drag **Smart Blend** from Effects > Transitions onto where they meet (or right-click the first and choose **Blend into the next song**). It finds a good place, glides from the first tempo to the second with the beats in step, evens out their loudness, and picks the way to mix that suits them. You can choose that yourself: **Beat Blend**, **Bass Swap**, **Filter Sweep** or **Echo Out**.
11. To rescue a bad recording, drop **Rescue Recording** (Effects > Sound > Fix a recording) on it. It listens to the clip and sets itself up to take out noise, wind and hum and even out the voice, and every part of it can be adjusted. The same group has a separate tool for each problem.
12. The meter at the right of the timeline shows how loud things are, left and right, and sums it up in a word: Quiet, Good or Too loud.
13. To tidy up a talk in one go, click it and press **✦ Touch up** (Shift+T). It listens to the clip and lists what it would cut: the loose start and end, long pauses, "um"s and sentences that were started again. Hear any of them with ▶ and untick what should stay. **Every word** shows all that is said as text: drag over words, or double-click for a whole sentence, and press Delete, and that part of the video goes with them. Words that are crossed out can be put back the same way. It can also frame a small picture over a blurred copy of itself, clean up the voice (noise, hum and echo out, loudness even) and fade out at the end. The listening happens on your computer (English only), and the result is ordinary clips and effects you can change.

    **Podcasts:** put each person's recording on a track of its own, one above the other (A1, A2, A3 and so on, with or without cameras), select them all and press **✦ Touch up**. It works out who talks when, and touches them up as one: recordings that started at different times are lined up by their sound, cuts go through every track at once, each voice is cleaned, a microphone goes quiet while its person isn't talking, and with several cameras the picture goes to whoever is. Music under it isn't cut. People who each recorded at home share no sound to line up by, so those stay where you put them.
14. To play a clip faster or slower, right-click it and choose **Speed** (Ctrl+R). Picture and sound change together, voices keep their pitch, and what follows moves along. **Changes on the way** makes it slow down or speed up inside the clip: pick a shape, then drag its points. **Play backwards** turns it round, its sound too.
15. To record yourself, put the playhead where you want to start and press **● Record** (Shift+R). Your microphone and camera are off until you pick them there and press **Turn on**, and off again as soon as you stop or cancel. Check that the bar moves, and record while the edit plays. Space stops, and the take lands on a free track, in the sequence you have open. The files are in Documents, in Oberon Pro Recordings.

    **Camera:** pick one, and you see yourself in the preview, just where you will be: all over the frame, or in the corner if there is already a picture there. **Screen** records what is on your screen, with you in the corner if the camera is on too. Move and resize yourself afterwards like any other clip. Everything stays on your computer.
16. For more with sound, press **D** or click **Sound** beside Adjust. In the **Mixer** every track has a level, a side and effects of its own, and **Make way** turns music down by itself while someone talks. **Loudness** measures the whole edit against what YouTube, podcasts or television ask for, and **Make it right** brings it there. **Pitches** in the Sound panel shows what is in a recording from low to high: draw a box around a beep, a ring or a cough and press **Mend** or **Take out**.
17. **Isolate**, next to Touch up on the timeline bar (or Shift+I), keeps one part of a clip and hides the rest: a person or a thing, a shape, or what is inside text.
    - For a person or a thing, point at the picture to see what a click would pick, and click it, or drag a box around it. The mouse wheel asks for a smaller or larger piece. Hold **Alt** and the plus becomes a minus: clicks then take parts away. The brush (B) paints by hand, and Alt works there too.
    - **Show cut out** shows the result as you pick, with the settings in Adjust beside it. **Follow through the clip**, right by the subject, or Enter, then finds it in every frame, both ways from there.
    - The rest can be see-through, so whatever is on the track below shows, or blurred, black and white, or one color. You can also soften the edge, grow or shrink it, or keep everything but the subject.
    - If it goes wrong somewhere, go to where it starts to and press **Correct it** in Adjust: the correction carries on from there.
    - **Blur a face or a thing**, in the same menu, hides it instead, with a blur, squares or one color that goes wherever it goes.
    - To make text or a shape go along with something, put it over the video, press **Stick to a subject** in Adjust and pick who or what. Drag it on the picture to place it beside them. It stays on them when you move, cut or resize the video, and it can grow as they get closer.
18. To turn a wide edit into a vertical one, press **Reframe** at the top (or Shift+V) and choose **Vertical 9:16**. You get a second version in a tab of its own, and the wide one stays as it was. Each clip fills the tall frame, and a calm camera keeps its subject in view.
    - The app finds the subject by itself, again after every cut in a clip, on your computer. You can go on editing meanwhile, and an export waits for it.
    - If it follows the wrong thing somewhere, stop there, click the clip and press **Follow something else…** in Adjust. Click the right one, and that shot follows it.
    - **Closer** zooms in, **Steady camera** says how much the camera stays put, and **Move across** and **Move down** place it by hand.
    - For one clip only, choose **Fill the frame and follow its subject** in the same menu. It is also an effect.
19. For a head start on a video for social media, press **▾** beside **+ Sequence** in Media and choose **New social media clip…** (or press Shift+C). Pick a few clips, a style, some words and a song. It finds the best moments, cuts them to the beat, and shows you the result as you choose. **Someone talking** keeps what is said instead, without the pauses, with captions. **Make sequence** puts this rough cut on a timeline of its own, and there you do the real edit.
20. Press **Export** (Ctrl+M), pick a preset, name the file, choose the folder it goes in, and wait for the bar. At the top, choose **Whole timeline** or **Marked part**, which is what lies between your In (I) and Out (O). The file looks and sounds like the preview, at full size. MP4s are made by your graphics card when it passes a quick check, which is faster; if it can't, or gives up partway, the processor does it instead.
21. Press `?` in the app for the full list of shortcuts.
22. To make the text bigger or calm the animations, click the project's name at the top and choose **Accessibility…**. Every control also has a name for screen readers.
23. Playback not smooth? Click **Auto** above the preview and choose **Speed check…**. It times playback, dragging and export on your computer with videos it makes itself, and **Use these settings** sets what suits it best. **Copy results** gives you every number as text. Nothing is sent anywhere.

## Arrange the window

Drag a panel's tab to move it: to the middle of another panel to share its space, or to an edge to sit beside it. Drag the borders to resize, and double-click a tab to fill the window with it. The **Layout** button has ready-made layouts (Edit, Vertical, Simple, Cutting, Effects, Gather, Sound), shows and hides panels, and saves your own. Your arrangement is kept between launches.

## Together with Driftwave

If you also have [Driftwave Media Player](https://github.com/HungrySkull64/driftwave-media-player), the two can hand files to each other. In Driftwave, turn on **Editor link** in ⚙ › App. In Oberon Pro, click the project's name and choose **Connect to Driftwave**. A **Driftwave** button appears at the top, with a teal dot once they have found each other.

- Watching something in Driftwave? Press the button and choose **Bring it in at this moment**. The file goes into Media and opens at the same spot, ready to mark.
- Right-click a clip in Media, in the preview or on the timeline and choose **Play in Driftwave** to watch the original file there.

It is off until you turn it on, stays on this computer, and each app works without the other.

## Keys

| Key | Action |
| --- | --- |
| V / C / A | Select / Cut / Push tools |
| H | Fit the picture in the viewer (scroll on it to zoom) |
| Space, K / L | Play / stop (hold K and tap J or L to step a frame; J reverse comes later) |
| ← / → (Shift: 5 frames) | Previous / next frame |
| ↑ / ↓, Home / End | Previous / next edit, start / end |
| I / O / X, Ctrl+Shift+X | Mark In / Out / clip, clear marks |
| `,` / `.` | Insert / Overwrite with the clip picked in Media |
| F | Preview over the full screen |
| `;` / `'` | Lift / Extract the marked range |
| Q / W | Trim the clip's start / end to the playhead and close the gap |
| Ctrl+K, Ctrl+Shift+K | Cut at the playhead, on all tracks |
| Delete / Shift+Delete | Delete / delete and close the gap |
| Ctrl+D / Ctrl+Shift+D / Shift+D | Cross dissolve / audio crossfade / both |
| Shift+E, M | Enable or disable clip, add marker |
| Ctrl+← / → | Previous / next keyframe |
| Ctrl+C / X / V, Ctrl+Alt+V | Copy / cut / paste, paste effects |
| Alt+drag | Duplicate a clip |
| Ctrl+drop | Drop from Media as an insert |
| Alt+click, Ctrl+L | Pick only the picture or only the sound of a clip; unlink or link them |
| Alt+scroll on a track header | Make that track taller or shorter (or drag its bottom edge) |
| +V / +A, right-click a header | Add tracks (up to 30 of each), rename, delete an empty one |
| M / S / L / ◉ on a header | Mute, solo, lock, hide a track |
| Drag [ ] on the ruler | Move the In and Out marks |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| = / - / \, S | Zoom in / out / fit, snapping |
| Shift+1 / Shift+5 / Shift+6 / Shift+7 | Media / Adjust / Sound / Effects panel |
| ` | Fill the window with the panel under the mouse |

## Download

Each CI run on GitHub builds Oberon Pro for Windows, Linux and Mac (unsigned). Windows gets an install wizard as well as a zip. It isn't code-signed yet, so SmartScreen may say "Unknown publisher": click **More info → Run anyway**.

## License

**Oberon Pro is free for noncommercial use.** You also have added permission to make money from any video you produce with it, including on monetized channels and in paid work for clients. The software itself may not be sold.

The full terms are in [LICENSE](LICENSE): the PolyForm Noncommercial License 1.0.0, which also lets you study and change the software for any noncommercial purpose, with that added permission. Copyright (c) 2026 HungrySkullMedia. See also [DISCLAIMER.md](DISCLAIMER.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
