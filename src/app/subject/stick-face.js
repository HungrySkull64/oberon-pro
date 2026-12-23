'use strict';
// Sticking text and shapes to a subject (stick.js): the button in the Adjust panel, and
// what it says once stuck.

// The video or picture under text or shape c at time t.
function videoUnder(c, t) {
  const layers = layersAt(t).map((l) => l.clip);
  return layers.slice(0, Math.max(0, layers.indexOf(c))).findLast(canIsolate);
}

// Opens the picture under c to pick what it sticks to.
function stickToSubject(c) {
  const t = isAt(c, tl.playhead) ? tl.playhead : c.start;
  const on = videoUnder(c, t);
  if (!on) {
    setStatusHint('Put it over a video first, and the playhead where the subject shows');
    return;
  }
  if (t !== tl.playhead) programSeek(t);
  const { id, params } = madeEffect(c);
  // A subject the video was isolated to needs no picking again.
  const reel = showsSubject(on, params.reel) ? params.reel : findEffect(on, 'isolate')?.params.reel || '';
  pickSubject(on, id, { owner: c, reel, range: framesUnder(c, on) });
}

function letGoOfSubject(c) {
  changeEffects(c, letGo(c, tl.playhead));
  setStatusHint('It stays where it is now');
}

// What is wrong, if anything, with what c is stuck to.
function stuckTrouble(c, reel) {
  if (!reel) return 'Its subject is missing: pick it again';
  const on = clipWithSubject(c, reel.id, Math.max(c.start, Math.min(clipEnd(c), tl.playhead)));
  if (!on) return 'What it sticks to is no longer under it';
  return waysToGoOn(reel, framesUnder(c, on)).length ? 'Not followed all the way' : '';
}

function stickFace(c, e, def) {
  const row = make('div', 'su-face');
  if (picking.on && picking.effect === e.id) {
    row.append(make('span', 'su-note', 'Pick on the picture what it should stick to.'));
    return [row];
  }
  const { reel } = e.params;
  const stick = make('button', 'btn', reel ? 'Correct it…' : '⌖ Stick to a subject…');
  if (!reel) sayAs(stick, 'Stick to a subject');
  stick.title = reel
    ? 'Go to where it goes wrong first: a correction carries on from there'
    : 'Click a person or a thing in the video, and this moves along with it';
  stick.addEventListener('click', () => stickToSubject(c));
  row.append(stick);
  if (!reel) return [row];
  const free = make('button', 'btn', 'Let go');
  free.title = 'Stop moving along with the subject, and stay where it is now';
  free.addEventListener('click', () => letGoOfSubject(c));
  row.append(free, make('span', 'su-note', stuckTrouble(c, reelShelf.get(reel))));
  const how = def.params.filter((p) => p.key === 'grows' || p.key === 'steady');
  return [row, ...how.flatMap((p) => effectControl(c, e, p))];
}
