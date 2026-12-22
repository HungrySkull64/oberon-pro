'use strict';
// One picture out of the preview at full size: to a file, or to the clipboard.
// It is drawn the way the export draws it, not taken from the smaller preview.

// The edit at time t, as it would be exported.
async function editFrame(t) {
  const size = { w: project.w, h: project.h };
  const out = renderCanvas(size.w, size.h);
  const layers = layersAt(t);
  const decoded = fromFiles(layers);
  const pictures = decoded.map((l) => openClipPicture(l.clip, t, size));
  fxFailed = false;
  try {
    for (const [i, l] of decoded.entries()) l.canvas = await clipPictureAt(pictures[i], t, { stopped: false });
    composite(layers, out);
  } finally {
    for (const p of pictures) p.player.stop();
  }
  if (fxFailed) throw new Error('your graphics card could not draw one of the effects');
  return out.canvas;
}

// The clip from Media that is showing, at its own size.
async function clipFrame() {
  const { m, time, fps } = src;
  const v = m.info.video;
  const size = { w: evenSize(v.width), h: evenSize(v.height) };
  const f = await makePlayer(m, size, { audio: false, fine: true }).exactFrame(Math.floor(time * fps + 1e-6));
  if (!f) throw new Error(`no picture there in ${m.name}`);
  const out = renderCanvas(size.w, size.h);
  const px = new Uint8ClampedArray(f.data.buffer, f.data.byteOffset, f.data.byteLength);
  out.ctx.putImageData(new ImageData(px, size.w, size.h), 0, 0);
  return out.canvas;
}

const hasPicture = () => (view.mode === 'timeline' ? tl.clips.length > 0 : !!(src.m && src.m.info.video));

// What to call the picture: the project or clip, and the time in it.
function frameName() {
  const name = view.mode === 'timeline' ? $('project-name').textContent : src.m.name.replace(/\.[^.]+$/, '');
  return `${name} ${$('tc').textContent.replaceAll(':', '-')}`;
}

// `give` gets the finished PNG and says what to tell the user, or null if they
// changed their mind.
async function grabFrame(give) {
  const name = frameName();
  try {
    if (activeMode().playing()) activeMode().pause();
    const picture = await (view.mode === 'timeline' ? editFrame(tl.playhead) : clipFrame());
    const png = await new Promise((done) => {
      picture.toBlob(done, 'image/png');
    });
    const said = await give(new Uint8Array(await png.arrayBuffer()), name);
    if (said) setStatusHint(said);
  } catch (e) {
    setStatusHint(`Could not take the picture: ${e.message}`);
  }
}

const saveFrame = () =>
  grabFrame(async (png, name) => {
    const file = await wc.savePicture(png, name);
    return file && `Saved ${file}`;
  });

const copyFrame = () =>
  grabFrame(async (png) => {
    await wc.copyPicture(png);
    return 'Picture copied';
  });
