'use strict';
// Shows a social clip before it is made: the very sequence that will be put on the
// timeline, drawn by the code that draws every edit, only with the small pictures of
// glimpses.js in place of the videos.

const PREVIEW_HIGH = 560; // pixels
const CARD_HIGH = 200;
const CARD_AT = 1; // seconds into the clip: its first words have come in

const socialShow = {
  sequence: null, // what plays
  playing: false,
  at: 0,
  last: 0, // when it was drawn last, in ms
  loop: false,
};

const socialEnd = (s) => inSequence(s, tlDuration);

// Draws sequence s at its time t on a canvas `high` pixels high.
async function drawSocial(canvas, s, t, high) {
  const layers = inSequence(s, () => layersAt(t).map((l) => ({ ...l, at: isMade(l.clip) ? 0 : srcTime(l.clip, t) })));
  const pictures = await Promise.all(layers.map((l) => (isMade(l.clip) ? null : glimpseAt(l.clip.m, l.at))));
  inSequence(s, () => {
    const out = { w: evenSize((high * project.w) / project.h), h: high };
    if (canvas.width !== out.w || canvas.height !== out.h) Object.assign(canvas, { width: out.w, height: out.h });
    const ready = layers.map((l, i) => {
      const [key, picture] = [`social${i}`, pictures[i]];
      if (!picture) return l;
      const { width: w, height: h } = l.clip.m.info.video;
      return { ...l, canvas: putPicture(key, picture, previewLayerSize(out, { w, h }, clipZoom(l.clip), 1e6)) };
    });
    composite(ready, { canvas, ctx: canvas.getContext('2d'), preview: true });
  });
}

function showSocial(s) {
  const wasEmpty = !socialShow.sequence;
  socialShow.sequence = s;
  if (!s) return;
  if (wasEmpty) Object.assign(socialShow, { at: calmMotion() ? CARD_AT : 0, playing: !calmMotion() });
  runSocialShow();
}

// Draws again and again while it plays, and once when something changed.
async function runSocialShow() {
  if (socialShow.loop) return;
  socialShow.loop = true;
  let drawn = null;
  socialShow.last = performance.now();
  while (socialShow.sequence && (socialShow.playing || drawn !== socialShow.sequence)) {
    const { sequence } = socialShow;
    const now = performance.now();
    // On a slow computer it skips pictures rather than time.
    if (socialShow.playing) socialShow.at = (socialShow.at + (now - socialShow.last) / 1000) % socialEnd(sequence);
    socialShow.last = now;
    await drawSocial($('so-picture'), sequence, Math.min(socialShow.at, socialEnd(sequence) - 0.01), PREVIEW_HIGH);
    drawn = sequence;
    await new Promise(requestAnimationFrame);
  }
  socialShow.loop = false;
}

function toggleSocialShow() {
  socialShow.playing = !socialShow.playing;
  showSocialPlaying();
  runSocialShow();
}

function showSocialPlaying() {
  const b = $('so-play');
  b.textContent = socialShow.playing ? '❚❚' : '▶';
  sayAs(b, socialShow.playing ? 'Stop the preview' : 'Play the preview');
}

function stopSocialShow() {
  Object.assign(socialShow, { sequence: null, playing: false });
  for (let i = 0; layerCanvases.has(`social${i}`); i++) forgetLayer(`social${i}`);
}
