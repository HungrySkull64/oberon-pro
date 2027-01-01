'use strict';
// Turns the speech on the timeline into captions. The words come from the speech
// recognition Touch up uses too (touchup/listen.js), which runs on this computer.

const CAPTION_LENGTHS = {
  // size: of the letters, as a share of the picture's shorter side
  short: { label: 'A few words', most: 3, lines: 1, size: 0.1 },
  line: { label: 'One line', most: 12, lines: 1, size: 0.065 },
  two: { label: 'Two lines', most: 24, lines: 1.8, size: 0.065 }, // not quite 2 lines, as they never fill up evenly
};
// The project's style kit as a look for captions, if it has one (style-kit/kit.js).
const kitCaptionLook = () =>
  project.kit?.captions && { name: project.kit.name, values: project.kit.captions.params, own: true };
// The looks to choose from: a later one of the same name is the user's own, or the kit's.
const captionLooks = () => [...looksOf('text').filter((l) => l.name !== PLAIN_LOOK), kitCaptionLook()].filter(Boolean);
const captionLookNamed = (name) => captionLooks().findLast((l) => l.name === name);

const NO_CAPTION_TRACK = 'There is no free video track for them';
// The look new captions get, and the one these captions have.
const usesKitCaptions = () => !!project.kit?.captions && !project.kit.captionsOff;
const nextCaptionLook = () => (usesKitCaptions() ? kitCaptionLook() : captionLookNamed(captionHow.look));
function captionLookOn(e) {
  const ofKit = kitCaptionLook();
  return ofKit && wearsLook(e, ofKit) ? ofKit : currentLook(e);
}

const CAPTION_KEY = 'captions';
// ums: leave them out
const captionHow = { length: 'short', look: 'Word lights up', ums: true, ...savedCaptionHow() };
const captionJob = { on: false, share: 0 };

function savedCaptionHow() {
  try {
    const { length, look, ums } = JSON.parse(localStorage.getItem(CAPTION_KEY)) || {};
    return {
      ...(CAPTION_LENGTHS[length] && { length }),
      ...(captionLookNamed(look) && { look }),
      ...(typeof ums === 'boolean' && { ums }),
    };
  } catch {
    return {};
  }
}

function setCaptionHow(change) {
  Object.assign(captionHow, change);
  localStorage.setItem(CAPTION_KEY, JSON.stringify(captionHow));
}

// What to listen to: the sound of the selected clips, or else of every video on the
// timeline, or else every sound (music has words too, but rarely ones to caption).
function clipsToCaption() {
  const sounds = (clips) => clips.filter((c) => hasSound(c) && !c.m.missing);
  const picked = sounds(withLinked(selectedClips()));
  if (picked.length) return picked;
  const all = sounds(tl.clips);
  const videos = all.filter((c) => c.m.kind === 'video');
  return videos.length ? videos : all;
}

function captionSize(length) {
  const { w, h } = unitFrame(project);
  return Math.round(Math.min(w, h) * CAPTION_LENGTHS[length].size);
}

// How new captions look: big and low in the picture, but above where phone apps
// put their buttons.
function newCaptionStyle() {
  const { w, h } = unitFrame(project);
  const tall = h > w;
  const plain = makeEffect('text');
  const look = nextCaptionLook();
  return {
    ...(look ? withLook(plain, look) : plain).params,
    size: captionSize(captionHow.length),
    wide: Math.round(w * 0.8),
    y: Math.round(h * (tall ? 0.18 : 0.33)),
    ...(usesKitCaptions() && captionParamsOf(project.kit)),
  };
}

// How captions put there now look: like the others there are, with `change` put on that.
function captionStyle(change) {
  const like = captionClips().find(sharesStyle);
  return like ? { ...madeEffect(like).params, ...change } : newCaptionStyle();
}

// The captions showing between two times, as far as they may be changed.
const captionsBetween = (from, to) =>
  captionClips().filter((c) => unlocked(c) && c.start < to - 1e-6 && clipEnd(c) > from + 1e-6);

// Puts these words on the timeline as captions, in place of the captions there
// between `from` and `to`. Gives how many there are.
function putCaptions(words, from, to, change) {
  const style = captionStyle(change);
  const { most, lines } = CAPTION_LENGTHS[captionHow.length];
  const room = { most, wide: style.wide * lines, widthOf: (texts) => textWidth(style, texts.join(' ')) };
  return putSpans(timeCaptions(groupWords(words, room)), style, captionsBetween(from, to));
}

// Puts captions on the timeline in place of the `old` ones. spans: [{ words, from, to }],
// with the `text` if it is more than its words. One undo step. Gives how many there are.
function putSpans(spans, style, old) {
  if (!spans.length) return 0;
  const before = snapshot();
  tl.clips = tl.clips.filter((c) => !old.includes(c));
  const track = trackOnTop(spans[0].from, spans[spans.length - 1].to);
  if (!track) {
    restore(before);
    return 0;
  }
  commit(before);
  tl.clips.push(...spans.map((s) => captionClip(s, track, style)));
  tl.selected.clear();
  timelineChanged();
  return spans.length;
}

function captionClip({ words, text, from, to }, track, style) {
  const made = makeEffect('text', { ...style, words: text ?? words.map((w) => w.text).join(' ') });
  const said = words.map((w) => [w.text, Math.max(0, w.from - from)]);
  return { ...newClip(MADE_MEDIA, track, from, 0, to - from), effects: [made], caption: { said } };
}

async function makeCaptions() {
  const ids = clipsToCaption().map((c) => c.id);
  if (!ids.length) {
    setStatusHint('Put a video with someone talking on the timeline first');
    return;
  }
  const { now } = stage;
  const heard = await listenToAll([...new Set(ids.map((id) => clipById(id).m))]);
  if (!heard) return;
  showSequence(now); // another may have been opened meanwhile
  const clips = ids.map(clipById).filter(Boolean); // some may have gone meanwhile
  const words = wordsOnTimeline(clips, heard).filter((w) => !captionHow.ums || !FILLERS.has(plainWord(w)));
  if (!words.length) {
    setStatusHint('No words were heard. It understands English only, for now');
    return;
  }
  const n = putCaptions(words, Math.min(...clips.map((c) => c.start)), Math.max(...clips.map(clipEnd)));
  setStatusHint(n ? `Made ${n} captions. Click one in the list to correct it` : NO_CAPTION_TRACK);
}

// The words in each of these media, as a map; null if stopped or it went wrong.
async function listenToAll(all) {
  const heard = new Map();
  Object.assign(captionJob, { on: true, share: 0 });
  showCaptionListening();
  try {
    for (const m of all) {
      const words = await wordsOf(m, (share) => {
        captionJob.share = (heard.size + share) / all.length;
        showCaptionListening();
      });
      if (!words || !captionJob.on) return null;
      heard.set(m, words);
    }
    return heard;
  } catch (e) {
    setStatusHint(`The words could not be read: ${errorText(e)}`);
    return null;
  } finally {
    captionJob.on = false;
    showCaptionListening();
  }
}

function stopListeningForCaptions() {
  captionJob.on = false;
  stopWords();
}

// Sets how long captions are. Gives what that changes in their style, now that of `styled`:
// letters still at their first size get the one that suits the new length.
function changeLength(length, styled) {
  const first = captionSize(captionHow.length);
  setCaptionHow({ length });
  return styled && madeEffect(styled).params.size === first ? { size: captionSize(length) } : {};
}

// Divides the captions there are again, keeping every correction and its time.
function setCaptionLength(length) {
  const clips = captionClips().filter(unlocked);
  const change = changeLength(length, styledCaption(clips));
  if (!clips.length) return;
  putCaptions(captionWords(clips), clips[0].start, Math.max(...clips.map(clipEnd)), change);
}

async function saveCaptionFile() {
  const captions = captionClips().map((c) => ({ text: captionText(c), from: c.start, to: clipEnd(c) }));
  const name = await ob.saveCaptions(srtText(captions), $('project-name').textContent);
  if (name) setStatusHint(`Saved ${name}`);
}
