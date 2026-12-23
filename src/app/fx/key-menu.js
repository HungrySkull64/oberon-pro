'use strict';
// Setting and removing keyframes in the Adjust panel: the diamond beside every
// control, and the right-click menus of a control and of one keyframe.

// The media time the Adjust panel shows and changes: the playhead, kept inside the clip.
function adjustTime(c) {
  const t = pictureTime(c, snapFrame(tl.playhead));
  return Math.max(c.in, Math.min(c.out - frameDur(), t));
}

const effectOf = (c, id) => c.effects.find((e) => e.id === id);

function toggleKey(c, id, p) {
  const e = effectOf(c, id);
  const t = adjustTime(c);
  const here = keyAt(e, p.key, t);
  const v = valueAt(e, p, t);
  changeEffects(
    c,
    here
      ? withKeys(
          c.effects,
          id,
          p.key,
          keysOf(e, p.key).filter((k) => k !== here),
          v,
        )
      : withKey(c.effects, id, p.key, t, v),
  );
}

// `toggle`: what a click does, if it isn't this control alone.
function keyButton(c, id, p, toggle = () => toggleKey(c, id, p)) {
  const b = sayAs(make('button', 'fx-key'), `Keyframe for ${p.label}`);
  b.title = 'Keyframe: click to set or remove one at the playhead · right-click for more';
  b.addEventListener('click', toggle);
  b.show = () => {
    const e = effectOf(c, id);
    b.classList.toggle('keyed', isKeyed(e, p.key));
    const here = !!keyAt(e, p.key, adjustTime(c));
    b.classList.toggle('here', here);
    b.setAttribute('aria-pressed', here);
  };
  b.show();
  return b;
}

// The right-click menu of a control: ready-made moves and clearing up.
function keyMenu(ev, c, id, p) {
  ev.preventDefault();
  const e = effectOf(c, id);
  const keys = keysOf(e, p.key);
  const end = c.out - frameDur();
  const put = (list) => changeEffects(c, withKeys(c.effects, id, p.key, list, valueAt(e, p, adjustTime(c))));
  const sweep = (a, b) =>
    put([
      { t: c.in, v: a, ease: 'linear' },
      { t: end, v: b, ease: 'linear' },
    ]);
  const now = valueAt(e, p, adjustTime(c));
  const items = [
    { heading: p.label },
    {
      label: keyAt(e, p.key, adjustTime(c)) ? 'Remove keyframe here' : 'Set keyframe here',
      action: () => toggleKey(c, id, p),
    },
  ];
  if (p.type === 'number') {
    const say = (v) => `${shortNumber(p, v)}${p.unit}`;
    items.push(
      { line: true },
      { heading: 'Over the whole clip' },
      { label: `${say(p.min)} to ${say(p.max)}`, action: () => sweep(p.min, p.max) },
      { label: `${say(p.max)} to ${say(p.min)}`, action: () => sweep(p.max, p.min) },
      { label: `${say(now)} to ${say(p.max)}`, disabled: now === p.max, action: () => sweep(now, p.max) },
    );
  }
  if (keys.length) {
    items.push(
      { line: true },
      { label: 'Play backwards', disabled: keys.length < 2, action: () => put(reversedKeys(keys)) },
      { label: 'Remove all keyframes', action: () => put([]) },
    );
  }
  openMenu(ev.clientX, ev.clientY, items);
}

// The menu of one keyframe.
function easeMenu(ev, c, id, p, i) {
  ev.preventDefault();
  ev.stopPropagation();
  const keys = keysOf(effectOf(c, id), p.key);
  const put = (list) => changeEffects(c, withKeys(c.effects, id, p.key, list, keys[i].v));
  openMenu(ev.clientX, ev.clientY, [
    { heading: 'On to the next keyframe' },
    ...EASES.map(([ease, label]) => ({
      label,
      checked: keys[i].ease === ease,
      action: () => put(keys.map((k, n) => (n === i ? { ...k, ease } : k))),
    })),
    { line: true },
    { label: 'Use for all of these', action: () => put(keys.map((k) => ({ ...k, ease: keys[i].ease }))) },
    { label: 'Remove keyframe', action: () => put(keys.filter((k, n) => n !== i)) },
  ]);
}
