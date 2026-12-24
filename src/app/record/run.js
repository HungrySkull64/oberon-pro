'use strict';
// A take from start to end: counting down, recording what is open (inputs.js) while the
// edit plays, and putting it on the timeline where the playhead was.

const run = {
  sound: null, // soundTake, while recording
  file: null, // where a voice on its own is written
  films: [], // [{ kind, film, place }], the screen under the camera
  began: 0, // AudioContext time the take began
  turn: 0, // counts takes, so that one that was stopped goes no further
};

const takeSeconds = () => Math.max(0, audioCtx.currentTime - run.began);

function keepSound(piece) {
  try {
    run.sound?.add(piece);
  } catch (e) {
    takeTrouble(e);
  }
}

const takeTrouble = (e) => endTake(`Recording stopped: ${errorText(e)}. `);

// ---------- Starting ----------

async function startTake() {
  if (recorder.stage !== 'ready' || $('rec-start').disabled) return;
  setRecStage('count');
  $('rec-stop').focus();
  const turn = ++run.turn;
  const stopped = () => turn !== run.turn;
  for (let n = 3; n > 0; n--) {
    recSays(`Recording in ${n}`);
    await pause(700);
    if (stopped()) return;
  }
  const files = await openFiles().catch((e) => ({ trouble: e }));
  if (stopped()) {
    dropFiles(files);
    return;
  }
  if (files.trouble) {
    setRecStage('ready');
    recSays(`Could not make a file for it: ${errorText(files.trouble)}`);
    return;
  }
  Object.assign(run, files);
  await playForTake();
  if (stopped()) return;
  setRecStage('on');
  recSays('');
  showTakeGhost();
  run.sound?.begin(run.began);
  for (const { film } of run.films) film.begin(run.began);
}

// Makes the files: a film each for the screen and the camera, or one for a voice alone.
// The sound goes with the camera, or else with the screen.
async function openFiles() {
  const files = { films: [], file: null, sound: null };
  try {
    for (const kind of ['screen', 'camera']) {
      const from = inputs[kind].open;
      if (!from) continue;
      const place = kind === 'camera' ? placeOfCamera(from.size) : null;
      files.films.push({ kind, place, film: await from.film(takeTrouble) });
    }
    if (inputs.mic.open) {
      const last = files.films.at(-1);
      if (!last) files.file = await ob.newVoiceFile(AUDIO_RATE);
      const to = last ? last.film.file.sound(AUDIO_RATE) : files.file;
      files.sound = soundTake((s) => to.write(s));
    }
    return files;
  } catch (e) {
    dropFiles(files);
    throw e;
  }
}

function dropFiles({ films = [], file }) {
  file?.discard();
  for (const { film } of films) {
    film.stop();
    film.file.discard();
  }
}

// Plays the edit meanwhile, if there is any left to play, and notes when it is
// heard: that is the moment the take has to line up with.
async function playForTake() {
  if (recorder.from < tlDuration() - frameDur()) {
    await progPlayFrom(recorder.from);
    if (prog.playing) {
      prog.gain.gain.value = $('rec-hear').checked ? 1 : 0;
      run.began = prog.clockStart + (audioCtx.currentTime - heardTime());
      return;
    }
  }
  run.began = audioCtx.currentTime;
}

// ---------- Stopping ----------

// Gives what was being recorded, and records no more of it.
function takeFiles() {
  const { films, file, sound } = run;
  Object.assign(run, { films: [], file: null, sound: null, turn: run.turn + 1 });
  progPause();
  return { films, file, sound };
}

// Stops, and keeps the take if there is anything in it. `why`: what to say first, if it wasn't the user.
async function endTake(why = '') {
  if (!isRecording()) return;
  const wasOn = recorder.stage === 'on';
  const at = audioCtx.currentTime;
  const files = takeFiles();
  const long = files.films.length ? at - run.began : files.sound?.seconds();
  if (!wasOn || !(long > 0.2)) {
    dropFiles(files);
    shutRecorder();
    if (why) setStatusHint(why + recBar.offAgain);
    return;
  }
  if (files.films.length) await keepFilms(files.films, at, why);
  else await keepVoice(files.file, why);
}

async function keepVoice(file, why) {
  shutRecorder();
  file.close();
  const m = await recordedMedia(file.path, binFolderNamed(binFolders, 'Voice').id);
  sayWhere(m.info && placeVoice(m, recorder.from), m.name, 'hear', why);
}

// The bar stays until the films are whole, so that they land in the edit they were made for.
async function keepFilms(films, at, why) {
  setRecStage('saving');
  recSays('Saving the recording…');
  const made = [];
  let trouble = '';
  const note = (e) => {
    trouble = errorText(e);
  };
  await Promise.all(films.map(({ film }) => film.end(at).catch(note)));
  closeInputs(); // saving can take a while, and needs none of them
  showSelfView();
  for (const { film, place } of films) {
    try {
      const m = await recordedMedia(await film.file.finish(), recordingsFolder());
      if (m.info) made.push({ m, place });
    } catch (e) {
      note(e);
    }
  }
  shutRecorder();
  const [c] = placeFilms(made, recorder.from);
  if (trouble) setStatusHint(`${why}Part of the recording could not be saved. ${trouble}`);
  else if (made.length > 1 && c)
    setStatusHint(`${why}Your screen and camera are on the timeline. Press Space to watch them.${recBar.offAgain}`);
  else sayWhere(c, made[0]?.m.name, 'watch', why);
}

const sayWhere = (c, name, sense, why) =>
  setStatusHint(
    c
      ? `${why}${name} is on ${trackLabel(trackById(c.track))}. Press Space to ${sense} it.${recBar.offAgain}`
      : `${why}It is in Media.${recBar.offAgain}`,
  );

function shutRecorder() {
  closeRecorder();
  programSeek(recorder.from);
}

const recordingsFolder = () => binFolderNamed(binFolders, 'Recordings').id;

// A recording as media, once it can be used.
async function recordedMedia(path, folder) {
  addMedia([path], folder);
  const m = media.find((x) => x.path === path);
  while (!m.info && !m.error) await pause(10);
  return m;
}

function dropTake() {
  if (!isRecording()) return;
  dropFiles(takeFiles());
  shutRecorder();
}
