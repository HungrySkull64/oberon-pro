'use strict';
// Seeing yourself while recording: the camera and the screen show in the preview, just
// where they will be on the timeline. Your own picture is mirrored, as in a mirror; the
// recording isn't.

const selfView = { camera: $('rec-self'), screen: $('rec-shown') };

// Where the camera goes: in the corner if there is a picture under it.
const cameraInCorner = () => !!inputs.screen.open || fromFiles(layersAt(recorder.from)).length > 0;
const placeOfCamera = (size) => cameraPlace(size, project, cameraInCorner());

function showSelfView() {
  for (const kind of ['camera', 'screen']) {
    const from = recorder.stage && inputs[kind].open;
    const el = selfView[kind];
    el.hidden = !from;
    if (el.srcObject !== (from ? from.stream : null)) el.srcObject = from ? from.stream : null;
    if (!from) continue;
    const place = kind === 'camera' ? placeOfCamera(from.size) : { x: 0, y: 0, scale: 100 };
    const r = placeInFrame(place, from.size, project);
    const parts = { left: r.x, top: r.y, width: r.w, height: r.h };
    for (const [side, part] of Object.entries(parts)) el.style[side] = `${100 * part}%`;
  }
}
