'use strict';
// Hearing a sound effect before adding it: a play button on its tile runs a few
// seconds of the selected clip (or a drum beat, if there is none) through it.

const LISTEN_SECONDS = 4;
const listening = { button: null, sources: [], timer: 0 };

function listenButton(item) {
  const b = make('button', 'lib-listen', '▶');
  b.title = 'Hear it on the selected clip';
  sayAs(b, `Hear ${item.name}`);
  showPressed(b, false);
  b.addEventListener('click', () => {
    b.blur(); // give the keyboard back to the shortcuts
    const again = listening.button === b;
    stopListening();
    if (!again) listenTo(item, b);
  });
  b.addEventListener('dblclick', (e) => e.stopPropagation()); // that would add the effect
  return b;
}

function stopListening() {
  clearInterval(listening.timer);
  stopSources(listening.sources);
  if (listening.button) {
    listening.button.textContent = '▶';
    showPressed(listening.button, false);
  }
  listening.button = null;
}

async function listenTo(item, b) {
  activeMode().pause();
  listening.button = b;
  b.textContent = '■';
  showPressed(b, true);
  await audioOut();
  const c = clipToHear();
  const from = c ? Math.max(c.start, Math.min(tl.playhead, clipEnd(c) - 1)) : 0;
  const s = (c && (await readClipSound(c, from, LISTEN_SECONDS))) || drumBeat();
  if (listening.button !== b) return; // stopped, or another one was pressed
  const sound = c || { start: 0, in: 0, out: LISTEN_SECONDS, effects: [] };
  const effects = [...clipEffects(sound, 'audio'), newEffect(item.type, sound, from)];
  const heard = withSoundEffects(effects, s, mediaTime(sound, from));
  const frames = heard.length / 2;
  const until = audioCtx.currentTime + 0.05 + frames / AUDIO_RATE;
  scheduleSamples(heard, frames, audioCtx.currentTime + 0.05, null, listening.sources);
  listening.timer = setInterval(() => {
    if (audioCtx.currentTime > until || activeMode().playing()) stopListening();
  }, 100);
}

// The clip whose sound is used: a selected one, or one under the playhead.
function clipToHear() {
  const here = (c) => c.start <= tl.playhead && clipEnd(c) > tl.playhead;
  return selectedClips().find(hasSound) || tl.clips.find((c) => hasSound(c) && here(c));
}

// Up to `seconds` of a clip's own sound from timeline time t, or null if none came.
async function readClipSound(c, t, seconds) {
  const want = Math.floor(Math.min(seconds, clipEnd(c) - t) * AUDIO_RATE) * 2;
  const s = new Float32Array(want);
  const player = makePlayer(c.m, { w: 2, h: 2 }, { video: false });
  // Of one that plays backwards, that stretch forwards: it is only to judge the sound by.
  player.start(c.back ? Math.max(c.in, mediaTime(c, t) - seconds) : mediaTime(c, t));
  let got = 0;
  const t0 = performance.now();
  while (got < want && performance.now() - t0 < 5000) {
    const part = player.readAudio(AUDIO_RATE / 2);
    s.set(part.subarray(0, want - got), got);
    got += Math.min(part.length, want - got);
    if (part.length) continue;
    if (player.ended()) break;
    await pause(5);
  }
  player.stop();
  return got ? s : null;
}

// The library's drum hits, over and over.
function drumBeat() {
  const hits = sampleHits();
  const s = new Float32Array(LISTEN_SECONDS * AUDIO_RATE * 2);
  for (let i = 0; i < s.length; i++) s[i] = hits.s[i % hits.s.length];
  return s;
}
