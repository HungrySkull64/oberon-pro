# Code guide

How Oberon Pro's code is laid out and how to keep it easy to read. `npm run lint` and CI enforce the parts a computer can check.

## The rules

1. **One job per file.** The comment at the top says what that job is. If it needs an "and" too many, split the file.
2. **Small enough to read in one go.** At most 300 lines a file and 60 a function, not counting comments. Lint stops anything bigger: split it or name a step, don't raise the limit.
3. **Sums apart from the screen.** What the app works out (`timeline/timeline.js`, `panels/dock.js`, `media/bin-tree.js`, `export/plan.js`, `project/project-file.js`, `fx/catalog.js`) has no page elements in it, and has tests. Drawing and mouse handling sit in other files and call it.
4. **Say it once.** Before writing a helper, look in `core/helpers.js` and the area's own files. The preview and the export share the same drawing and mixing code, so they can't drift apart. Pictures from 10-bit video are `deep`: 16-bit floats from the file, through the effects, to a file with room for them. Make a canvas that carries a clip's picture with `context2d()` and fill it with `putPixels()` (`core/helpers.js`), and it stays that way. After changing the edit call `timelineChanged()`, after changing how clips look or sound `lookChanged()`, and after changing only what is picked `selectionChanged()`.
5. **Plain names and plain comments.** Names say what a thing is. Comments say why, or what a caller needs to know, never what the next line plainly does.
6. **Nothing left lying around.** Code that nothing uses is deleted, not kept for later.
7. **Behaviour changes on purpose only.** Tidying and new behaviour go in separate commits, and the walkthrough (below) must agree.
8. **Formatting isn't up for discussion.** `npm run format` does it.

## Where things are

| Folder | What's in it |
| --- | --- |
| `src/main.js`, `src/main/` | The app process: window, dialogs, project files, saving exports, finding the engine and FFmpeg, `guard.js`, what the window may never do, and `crashed.js`, which opens the window again if its process stops |
| `src/preload.js` | The only bridge between the window and the engine |
| `src/index.html`, `src/styles/` | The window's page, and one stylesheet per area |
| `src/app/core/` | Helpers (`helpers.js` has `make()` for page elements), the sound output, pop-up menus and the keys of open drop-down lists, used everywhere. `comfort.js` keeps the text size and whether animations are calm, `comfort-window.js` is the Accessibility window |
| `src/app/panels/` | The movable panels: `dock.js` the layout as data, `layout-view.js` drawing it, `tab-drag.js` moving them. `spaces.js` goes in and out of the layouts that are spaces of their own, Color (G) and Sound (D). What Edit has too stands in the same place there |
| `src/app/viewer/` | The viewer: transport buttons, pictures on canvases, zoom, playing a source clip |
| `src/app/timeline/` | The edit: `timeline.js` the data and undo, `edits.js` the basic edits, `commands.js` what keys and buttons do, then drawing, snapping, tools, dragging and dropping. Only the clips in sight are drawn (`in-sight.js` says which, `draw.js` draws them, `waves.js` keeps their waveforms, drawn in the screen's own pixels from what `soundSides()` read of each side, with the sums in `wave-shape.js`), so never look for a clip's element to learn about the clip: it may not be there. How high a track is drawn is `heightOf()` (`track-room.js`), not its `h`: the sound tracks fill what room is left, and the video tracks can be out of sight. `new-tracks.js` makes tracks for clips dragged past the last one. `prevAdjacent` and `nextAdjacent` search all clips: ask `clipsNear` (`playback/clips.js`) for the few that matter first, or go through many inside `withNeighbours`. `speed.js` is how a clip plays: at one speed, with a ramp (`ramp.js`) or backwards. `in-between.js` says which slowed clips get pictures drawn in between the filmed ones, and for which moments: what goes by the frame that shows asks `shownTime`. Between the timeline and a clip's media always go by `mediaTime`, `timeOfMedia` and `mediaSpan`, cut with `trimmedTo`, and ask `pictureTime` for a picture: `c.in + t` is only right for clips that play as they were filmed |
| `src/worklets/` | Code that runs beside the window, on the sound card's time: the microphone |
| `src/app/playback/` | Playing the edit: `clip-player.js` gives the player for a clip's picture (use it, not `makePlayer`, for clips on the timeline; the engine draws the pictures of smooth slow motion, `engine/core/src/between.rs` and `player/smooth.rs`), which clips show when, sound, playing, and the still frame while paused. `strips.js` keeps small pictures ready so the viewer follows a dragged playhead, `strip-plan.js` says which. `sound-queue.js` puts the whole mix (`mixer/desk.js`) on the speakers and makes it again when a setting changes, going back with its marks. `scrub-sound.js` plays the sound during a drag. `pace.js` is how fast it plays, for the edit and for a source clip, and `rewind.js` plays backwards by moving the playhead as a drag would. `prepare.js` makes heavy parts of the edit ready while it is paused: small videos that `prepared.js` plays instead of drawing them. `prepare-plan.js` says which, and when a part has to be made again; `prepare-cost.js` measures what is heavy on this computer. Exports never use them. Whatever new the picture of a clip depends on, besides its own fields and files, must be added to `partKey()`. A file that can't be opened never stops the preview: `makePlayer` goes on without it and `media/missing.js` says which is gone. With `fine`, for a finished video, it is an error |
| `src/app/sequences/` | Several edits in one project. `sequences.js` holds them and says which is on stage: only that one is in `tl`, `TRACKS` and `project`, and `inSequence` puts another there for a moment. One placed in another is a clip like any other: `player.js` and `sound.js` play it the way the engine plays a file, `strips.js` follows a dragged playhead through it. `commands.js` is what can be done with them, `tabs.js` the tabs |
| `src/app/fx/` | Effects and transitions. `effects/` has every effect: its controls, with its shader if it is for pictures. `looks/` has their ready-made settings. `catalog.js` lists them, `sound-groups.js` sorts the sound ones, `sound.js` puts them on sound: the engine runs them (`engine-steps.js` tells it how, `engine/core/src/sound/` has their code), and they stay alive there from piece to piece, `keys.js` works out keyframes, `key-lane.js` draws their lanes in Adjust and `key-drag.js` is the mouse in them, `transitions/` has every picture transition with its controls and shader (`parts.js` is what they share: a new one that uncovers, moves or bends a picture needs only a few lines), `transition-settings.js` what a clip keeps of them, `transition-span.js` where they lie and which is picked, `gpu.js` draws, `tile-moves.js` says what moves in an effect's tile while the mouse is over it (a new effect needs an entry), `put-on-clips.js` adds them to clips, and `adjust.js` and `library.js` are the two panels |
| `src/app/color/` | Grading: `curve.js` is curves as data, `lut.js` is a look file as the engine reads it (`engine/core/src/look.rs`) and `lut-shelf.js` keeps them, `wheels.js` and `curve-editor.js` are drawn in the Adjust panel, `scopes.js` is the Scopes panel with its sums in `scope-sums.js`, and `match.js` balances a clip or matches it to another, with the engine's sums (`engine/core/src/grade.rs`). The effects themselves are in `fx/effects/grade.js` and `secondary.js`. The Color space, a layout with its own panels: `space.js` goes into it, `grade.js` is a clip's grade as steps (its color effects), `panel.js` and `step-view.js` show them and `grade-menu.js` uses them elsewhere. `look-list.js` has every look and `looks-panel.js` shows them on the clip's own picture. `compare.js` lays another picture over the preview, never over an export. `picked.js` works out a color pointed at with `sampler.js`, `camera-log.js` has the camera makers' formulas, and `bake.js` with `cube-file.js` saves a grade as a `.cube` |
| `src/app/shapes/` | Text and shapes, which are clips without a file (`made.js`). Their controls are in `fx/effects/` with the effects. `outline.js`, `text-lines.js` and `box.js` are the sums, `stacks.js` says what a shape cuts, `paint.js` draws them, `frame.js` is the frame to drag on the picture, `add.js` the buttons |
| `src/app/mixer/` | Adding the clips up: every track is a strip with a level, a side, effects and a track to make way for, and so is the whole mix (`strips.js`, saved on the track and on `project`). The engine mixes them on a thread of its own (`engine/core/src/mix/`), so nothing on this side touches samples: `desk.js` orders the mix piece by piece and hands it out, for the preview and the export alike, `plan.js` works out what the mix, its tracks, clips and placed sequences need for each piece, and `clip-pages.js` what one clip does. Anything new that a clip's sound goes by must be part of its page, and of `mixSettings()` if it can change while the edit plays. `panel.js` and `strip-view.js` are the Mixer panel; a strip picked in it (`strip-pick.js`) stands in for a clip in Adjust. `loudness.js` has the sums of the Loudness panel (`loudness-panel.js`), from what the engine hears (`engine/core/src/sound/loudness.rs`), and `measure.js` listens to the whole edit and brings it to a goal |
| `src/app/sound/` | The Sound panel and mixing songs. `room.js` says what the panel shows, `part-edits.js` and `volume-line.js` make its edits, `blend-math.js` and `stretch.js` keep two songs in step, with the engine (`engine/core/src/sound/`) making the sound at another speed, `mixes.js` has the ways to mix them and `song-shape.js` finds where. `pitch-view.js` shows its pitches in place of the wave, drawn in `pitch-tiles.js`; what is repaired there is the effect Spot Repair (`fx/sound-spots.js`). `levels.js` and `meter.js` are the loudness meter beside the timeline, with a red light on top of each side; `TOO_LOUD` is the one limit for what counts as too loud |
| `src/app/record/` | Recording a voice, a camera and the screen onto the timeline. `take.js` works out what sound belongs to a take and where it lands, `film.js` the same for pictures, both by the sound card's clock. `mic.js` and `camera.js` open what is recorded and write it down, `inputs.js` keeps what is picked and turns it on, which happens only after the person pressed Turn on, `self-view.js` shows it in the preview where it will be, `run.js` is a take from start to end and `bar.js` the bar with the buttons. The files are `src/main/voice-file.js` and `film-file.js`: pictures and sound are written apart as they come, and FFmpeg joins them at the end, or after a crash the next time the bar opens |
| `src/app/touchup/` | Touch up: `slips.js` finds slips in the words, `plan.js` works out every cut, `apply.js` puts it on the timeline, the rest is its window. `said.js` is editing by words: everything said as one row, and what taking words out of it cuts; `word-view.js` shows it. Several clips at once (a podcast) go through `stack.js` (what each layer does, what to cut), `shots.js` (whose camera shows) and the other `stack-` files. Once all is done, `loud-check.js` has the finished mix listened to, and `too-loud.js` turns down only the moments that go over full, by the meter's own limit, with a second Volume after a clip's other effects. The engine says who talks when (`engine/core/src/talk/`) and lines them up by sound (`engine/core/src/line_up.rs`). The words come from `src/main/words-process.js`, which runs the speech model |
| `src/app/captions/` | Captions, which are text clips that know when each word was said. `group.js` divides the words into captions, `captions.js` corrects, divides, joins and styles them, `make.js` puts them on the timeline, `srt.js` writes and reads `.srt` files, `open.js` makes captions of one, and `panel.js` is their panel. `shapes/word-times.js` says which word is being said and `shapes/word-moves.js` how it pops or bounces |
| `src/app/style-kit/` | Style kits: how an edit's text, captions, shapes and colors look, kept under a name for any project. `kit.js` takes the style out of an edit and puts it on another, `shelf.js` keeps the kits on this computer and uses one, `menu.js` is their menu behind the project's name and the kit's colors beside every color control. A kit holds whole effects, so a new control of text or shapes is in it by itself; one that is about a single clip must be marked `keep`. The project has a copy of the kit it uses (`project.kit`), which new text, shapes and captions start with |
| `src/app/subject/` | Picking a subject and following it, for Isolate and whatever else has a `reel` control. `menu.js` is the Isolate button's menu. `picks.js` works out what clicks and strokes mean and which frames to follow, `picking.js` keeps what is picked, `pick-mouse.js` is the mouse and keys, `pick-tools.js` the buttons around the picture and `pick-view.js` the picture itself. `following.js` follows it through the clip. `reel.js` keeps the outlines it finds, packed by the engine (`engine/core/src/outlines/`), and `reel-shelf.js` has them ready for the effect (`fx/effects/isolate.js`). The engine also works out where the subject is in each frame, for what goes along with it (`subjectPath()`); `path.js` evens that out. `stick.js` carries text and shapes along with a subject in the video under them, `stick-face.js` is their button, and `fx/effects/cover.js` blurs one. They come from `src/main/subject/`, which runs the subject model in a process of its own, on every fourth frame and wherever the frames between those change too much to work out (`between.js`), and tidies the outlines (`tidy.js`) |
| `src/app/areas/` | Areas drawn on the picture that an effect is kept to (Where: A drawn shape). `loops.js` is an area as data and everything that changes it, `trace.js` makes one from a line drawn freely or a picked subject's outline, and `mask.js` draws it for the graphics card. `face.js` is its row in Adjust, `draw.js` drawing a new one, `area-edit.js` changing its points on the picture, and `wand.js` the magic wand, which picks like Isolate does (`subject/picking.js`) |
| `src/app/reframe/` | Turning a wide edit into a vertical one. `track.js` is where a clip's subject is, seen a few times a second, `camera.js` works out from that what the frame shows, `watching.js` has the subjects found in the background, one clip after another, and `refit.js` makes the clips of the other version. `menu.js` is the Reframe button. The effect is `fx/effects/reframe.js`. The subjects come from `src/main/subject/watcher.js`, with `guess.js` to tell what a shot is about and `cuts.js` to notice where another one starts |
| `src/app/steady/` | Taking the shaking out of a clip. How the camera moved comes from the engine (`engine/core/src/motion.rs`): `looking.js` asks for it in the background for every clip with the effect that needs it, and `motion.js` is what is kept of it, on the effect. The engine also works out the way the camera should have gone and how far to zoom in to hide the edges (`engine/core/src/steady.rs`); `smooth.js` keeps that for each setting. `steadied.js` puts that on the picture, and on the places of whatever follows a subject in it: anything new that goes by places on a clip's picture must ask it too. The effect is `fx/effects/steady.js` |
| `src/app/social/` | The social media clip: a sequence that starts with a rough cut of a few clips. `styles.js` holds the looks (to add one, add an entry), `moves.js` how pictures and words move in them. `moments.js` scores what is seen in a clip and finds the best parts, `cut.js` makes the list of shots, on the beat or by what is said, and `lay-out.js` puts it all on the tracks of a new sequence. Those five work without page elements. `glimpses.js` looks through the clips, `preview.js` plays the result in the window, `choices.js` remembers what was chosen and `window.js` is the window |
| `src/app/media/` | The media bin. `light-copies.js` has lighter copies of heavy videos made (by `src/main/light-copy-maker.js`), which the preview reads instead: `pictureFile()` says which file to use, and exports always get the original |
| `src/app/project/` | Saving, opening and new projects. `project-file.js` says what an `.oberon` file holds, `settings.js` works out the project's size, frame rate and sound, `load.js` puts a project in the window, `save.js` keeps track of unsaved work, `collect-window.js` copies a project with its media into one folder |
| `src/app/start-page/` | The page the app opens on. `start-page.js` shows it over the editor, which waits behind it with an empty project, and `recent.js` is what it says about earlier projects |
| `src/app/tour/` | The look around for someone new. `stops.js` is what it shows and says: keep it short, and up to date when a panel moves. `place.js` works out where the card goes. It is offered once, the first time the app is ever opened (`src/main/first-time.js`), after the first new project |
| `src/app/link/` | Working with the Driftwave player: `driftwave-words.js` what the button says, `driftwave.js` handing clips over. The connection is `src/main/driftwave-link.js` |
| `src/app/export/` | The Export window and rendering to a file. An export can also run while the person keeps editing: `background.js` hands a copy of the project to a hidden window (`src/main/export-helper.js`), which loads this same page and there only runs `helper.js`. A script that does something as it loads, like deleting or making files, must not do it when `ob.background.isHelper`. Whatever new an export needs that a project file doesn't hold must be handed over in `exportBehind()`. `broken-off.js` notes files whose picture ends too soon, and the window says so when the video is ready |
| `src/app/speed-check/` | The speed check. `scenes.js` lays out an edit that is never part of the project, `timing.js` times playing, stopping and exporting it with the app's own players and exporter, `run.js` does it all in turn, and `verdict.js` works out from the numbers which settings suit the computer. Work done in the background waits while `speedCheck.job` is set: anything new of that kind must too, or it is timed along. The test videos come from `src/main/speed-check.js` |
| `src/app/keys.js`, `src/app/start.js` | Every shortcut in one list, and what runs last |
| `engine/core/` | The Rust engine, with no ties to Node or the window, so Driftwave can share it |
| `engine/node/` | The thin layer that lets JavaScript call it |
| `test/` | Tests. `test/app/` uses the real app |
| `models/` | The subject model, made by `scripts/subject-model/convert.py`, which says how |
| `scripts/` | Building, packaging and checking. `installer/` is the Windows install wizard, built by `installer.js` with [NSIS](https://nsis.sourceforge.io) from the packaged app |

The window's scripts are classic scripts sharing one scope, loaded in the order `index.html` lists them. A new file must be added there. `npm run check` finds one that is missing, a name used before it is loaded, and a name used twice.

## Usable by everyone

- Every control has a name in words for screen readers. One that shows only a sign (▶, ✕) or no words gets it with `sayAs()`, or `aria-label` in `index.html`; a `title` alone is only a hint. On/off buttons use `showPressed()`. The walkthrough fails on a control without a name.
- Movement the person didn't ask for, like a picture that moves under the mouse, first checks `calmMotion()`. CSS animations are calmed by `styles/comfort.css`.
- The text size setting enlarges the whole window, so a panel must still work in two thirds of its room: let rows wrap or scroll.

## Project files

People keep their project files for years, so what is in them must keep its meaning:

- Projects end in `.oberon`. Up to 1.0.1 the app was called WaveCut Pro and they ended in `.wavecut`: those must always open.
- Clips, tracks and effects are saved as they are, so a new field on them is saved by itself. Keep them plain data: no page elements, players or functions.
- Never rename an effect, a control or a field that has shipped. When a new field is missing (an older file), use a sensible default.
- Anything new that belongs to a project but isn't on a clip, track or effect must be added to `project-file.js`, both ways, with a test.
- Effects are set in pixels of a 1080p project (`unitFrame`), so an edit looks the same at any project size.
- A project with more than one sequence is saved as format 4, with a list of them. A clip of a sequence names it by its id (`sequence`).
- Text and shapes have no media: their `media` is `null`. Only a project that has some is saved as format 2, so older apps can still open the others.
- A project with a clip that plays backwards or with a ramp, or that uses the mixer, is saved as format 5.
- A project with an effect kept to a drawn area is saved as format 6.
- People share their projects, so nothing in one tells whose computer it was made on or in which folders things are. A media file is saved as its name, a key that only this computer can turn into a path (`src/main/known-places.js`), and where it is seen from the project if it is right beside it (`near`). Never save a path. Projects up to 1.2.0 have full paths, and must always open.
- Copies made to be shared don't say where they were filmed (`engine/core/src/filmed_at/`). It is wiped in place in the copy, so the pictures and sound stay exactly the same. The original is never touched.
- Raise `PROJECT_FORMAT` only when an older app would misread the file.

## Files from other people

Videos and projects can come from anyone, so nothing in them is trusted:

- Give FFmpeg a media file only through `ffmpeg::add_input` (engine) or `startReading` (`src/main/ffmpeg.js`). FFmpeg then isn't told the file's name but gets it opened, and can't be made to open other files or web addresses. A new kind of file goes on both lists.
- On Windows such an FFmpeg is also sealed off, in what Windows calls an app container (`engine/core/src/ffmpeg/sealed.rs`): even one taken over through a flaw can't reach the person's files, the network or other programs. The app process can't start one itself, so it goes by way of `oberon-reader.exe`. On a computer where FFmpeg can't work that way at all, it runs as before; that is settled before any file is read. Linux and Mac don't seal it off yet. An FFmpeg that only makes files from the app's own pictures and sound isn't sealed.
- Check what comes out of a project where it is read (`project-file.js`): numbers are numbers, sizes are above zero, times end somewhere (`isMoment`). Unpack with a limit. `effect-values.js` checks every control's value by its kind, so a new kind of control goes in its list too.
- The engine sets its own limit on any size it is given before making room for it. A task does its work inside `careful`, and every other function has `#[napi(catch_unwind)]`: without them, one slip closes the whole app.
- Never look for a file a project names before `network-places.js` has had its say.
- Put text on the page with `textContent` or `make()`, never as HTML.
- The window can't leave its page, go online or load a file from another computer (`src/main/guard.js`), and the preload only writes to files the user picked. Keep it that way when adding to the preload.
- Start other programs by their full path.
- `npm run check:parts` looks for known problems in the parts the app is built on. CI runs it with every build, and a problem in something that ships stops the build. The cure is nearly always a newer version.

## Nothing private goes out

The repository, its history, CI's logs and every release are public, and what has been public once can't be taken back.

- No keys or passwords, personal email addresses, real names or folders with somebody's name: not in code, comments, tests, pictures or commit messages. Commit with a no-reply address. Made-up people in tests are Jo and Lena.
- `npm run check:private` looks for these in everything committed, older versions too. Run it after committing and before pushing: afterwards is too late. It can't recognise a real name or what a picture shows, so look at those yourself.
- CI runs it again, and opens up the zips and the install wizard to check every file in them. If either finds something, no release draft is made.
- It says where something is, never what. Keep it so, and never write what it should protect into its rules or tests.
- Something it finds that isn't private is allowed in `scripts/private/rules.js`, as narrowly as possible.
- The app itself holds no keys and has no accounts. Anything that would need one doesn't belong in it.

## Checking that everything still works

| Command | What it does |
| --- | --- |
| `npm run check` | Load order and names |
| `npm run lint` | Mistakes, and files or functions that got too big |
| `npm run lint:engine` | The same for the engine (Rust) |
| `npm test`, `npm run test:engine` | The sums, and the engine |
| `npm run check:parts` | Known security problems in what the app is built on (needs the internet) |
| `npm run check:private` | Nothing private in anything committed |
| `npm run test:app` | Opens the real app and uses it with mouse and keys, comparing the edit after every step with a recording. Then checks that closing and crashing lose no work, and what someone new sees |

If you changed behaviour on purpose, record again with `npm run test:app -- --update` and check that the difference in `test/app/walkthrough.json` is only what you meant. Add a step to `test/app/steps/` for each new feature.

To compare two versions down to the pixels, save both with `npm run test:app -- --keep DIR` and compare the folders. Only the fading hint at the bottom right may differ.

The recording is made on Linux with a 1600×1000 screen: `xvfb-run -a -s "-screen 0 1600x1000x24" npm run test:app`. The first time, run `node node_modules/electron/install.js` and `npm run speech`.

## The Windows install wizard

`npm run installer`, after `npm run package`, makes `dist/Oberon-Pro-Setup-<version>.exe`. CI does it with every build, then uses the wizard with the mouse on a drive of its own (`test/app/install-wizard.js`): on a bare drive, in folders with spaces and accents, in Program Files, over an older version, with the app open, and removing it.

- Any folder on any drive must work. One that Windows protects is installed for everyone, after Windows has asked for permission.
- Installed for everyone outside Program Files, the app's folder is locked (`lock.nsh`): only administrators can change it. It then has to lie right on a drive, because whoever can change the folder around it could swap it.
- Removing or updating deletes only the app's own files, never its whole folder: people save things there.
- An update keeps what the person chose: the folder, the desktop icon, and whether projects open with a double-click.
- It replaces WaveCut Pro, the app's name up to 1.0.1, like any older version (`old-name.nsh`).
- `UNINSTALL_KEY` in `wizard.nsi` never changes, or a new version won't find the old one.

## Other people's software

Everything that ships with the app needs a row in `THIRD_PARTY_NOTICES.md` and its license text in the app's folder. `npm run package` collects the texts of the engine's Rust parts itself (`scripts/engine-licenses.js`). For anything else that comes without its text, add it to `licenses/`, and bring it up to date when that part gets a new version.

The FFmpeg in the Windows and Linux apps is our own build (`scripts/build-ffmpeg.js`, which needs Docker; CI runs it). `scripts/ffmpeg-recipe.js` says what is in it. Ready-made ones often can't ship: many can unlock copy-protected DVDs, and some have a license that forbids sharing them. `npm run package` stops at either. Never link FFmpeg's libraries into the engine: its GPL would then cover the whole app.

## Version numbers

Builds are numbered MAJOR.MINOR.PATCH ([semantic versioning](https://semver.org)), set in one place: `version` in `package.json`. The app shows it in its title and status bar, and CI puts it in the names of the zips and the install wizard (`Oberon-Pro-0.7.0-win-x64.zip`) and the "Latest build" notes.

- Before handing over a build with new features, raise the middle number: `npm version minor --no-git-tag-version` (0.7.0 → 0.8.0).
- For a build that only fixes things, raise the last: `npm version patch --no-git-tag-version` (0.8.0 → 0.8.1).
- 1.0.0 is for when the v1 list in `docs/spec.md` is done.
- A published release is tagged `v` and the number, like `v0.7.0`. The FFmpeg source and its build scripts go with it: `scripts/ffmpeg-source.js` puts them on the draft that CI makes. Write the notes in `docs/releases/X.Y.Z.md` first: that draft then comes with its title, tag and notes, and only has to be published.
