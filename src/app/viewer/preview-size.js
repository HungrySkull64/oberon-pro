'use strict';
// How big the preview's pictures are: the user's choice, and what comes of it
// for a paused, a playing and a dragged picture. Only the preview: exports are
// always full size. No page elements here (quality-menu.js has the menu).

// Lines in the picture of a landscape project.
const QUALITY_LEVELS = [1080, 720, 540, 360];
const DRAG_LONGEST = 1280; // pixels: enough for a picture in motion

const quality = {
  level: 'auto', // or one of QUALITY_LEVELS
  lighter: false, // half as sharp while playing
  effects: true, // draw them in the preview
  shown: 720, // lines the viewer has room for on screen

  // auto: sharp enough for the room there is, but at least 720 so making the
  // window bigger rarely changes it. Playing at 1080 has to be asked for.
  still() {
    if (this.level !== 'auto') return this.level;
    return this.shown > 760 ? 1080 : 720;
  },
  playing() {
    const level = this.level === 'auto' ? 720 : this.level;
    return this.lighter ? Math.max(360, level / 2) : level;
  },
  // The longest side of the pictures shown while the playhead is dragged.
  dragging() {
    return Math.min(DRAG_LONGEST, (this.still() * 16) / 9);
  },
};

// The size for one clip's picture in a preview of size `out`: larger when the clip is
// enlarged `zoom` times, so that it stays sharp, but at most `most` pixels.
const LAYER_MOST = { still: 4e6, playing: 1920 * 1080 };
function previewLayerSize(out, media, zoom, most) {
  const fit = Math.min(out.w / media.w, out.h / media.h);
  const k = Math.max(1, Math.min(zoom, 1 / fit, Math.sqrt(most / (out.w * out.h))));
  const even = (n) => Math.max(2, Math.round((n * k) / 2) * 2);
  return { w: even(out.w), h: even(out.h) };
}

// The size to decode a w x h picture at: fits the level's 16:9 box, never enlarged.
function previewSize(w, h, level) {
  const s = Math.min((level * 16) / 9 / w, level / h, 1);
  const even = (n) => Math.max(2, Math.round((n * s) / 2) * 2);
  return { w: even(w), h: even(h) };
}
