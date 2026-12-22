'use strict';
// Files dragged in from the computer, before they are dropped. Until the drop
// the computer only says what type each file is (video, sound, picture), not
// its name or length, so the timeline shows a guess of where it will land.

const GUESS_SECONDS = 5; // drawn length for a file whose length isn't known yet

// 'video', 'audio' or 'image' for a type such as "video/mp4". Unknown types
// are treated as video: that's what most dropped files are.
function draggedKind(type) {
  if (/^audio\//.test(type || '')) return 'audio';
  if (/^image\//.test(type || '')) return 'image';
  return 'video';
}

// "1 video", "2 sound files", "3 files" for the ghost's label.
function dropLabel(kinds) {
  const n = kinds.length;
  const kind = kinds.every((k) => k === kinds[0]) ? kinds[0] : null;
  const noun = { video: ['video', 'videos'], audio: ['sound file', 'sound files'], image: ['picture', 'pictures'] }[
    kind
  ] || ['file', 'files'];
  return `${n} ${noun[n === 1 ? 0 : 1]}`;
}

// How long the files will roughly take up, back to back: pictures are known,
// the rest are a guess. Returns { len, known }.
function dropGuessLength(kinds) {
  const len = kinds.reduce((s, k) => s + (k === 'image' ? STILL_SECONDS : GUESS_SECONDS), 0);
  return { len, known: kinds.every((k) => k === 'image') };
}

// The track the first file lands on when dropped over `wanted` (the same rule
// as trackFor: a video dropped on a sound track goes on as sound only).
function dropTrackFor(kind, wanted) {
  const want = kind === 'audio' ? 'audio' : 'video';
  if (wanted && (trackKind(wanted) === want || (trackKind(wanted) === 'audio' && kind === 'video'))) return wanted;
  return baseTrack(want);
}
