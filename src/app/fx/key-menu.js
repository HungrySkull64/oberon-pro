'use strict';
// Setting and removing keyframes in the Adjust panel: the diamond beside every
// control, and the right-click menus of a control and of one keyframe.

// The media time the Adjust panel shows and changes: the playhead, kept inside the clip,
// or the keyframe it is on.
function adjustTime(c) {
  const t = pictureTime(c, snapFrame(tl.playhead));
  return onKeyframe(c, Math.max(c.in, Math.min(c.out - frameDur(), t)));
}

// Before a keyframe is set or changed: with the playhead somewhere else, that would be at
// an end of the clip and out of sight, so the playhead goes there.
function comeToClip(c) {
  if (isAt(c, tl.playhead)) return;
  programSeek(timeOfKey(c, adjustTime(c)));
  followPlayhead();
}

const effectOf = (c, id) => c.effects.find((e) => e.id === id);

// Sets a keyframe at the playhead on all of these controls, or removes it from all.
function toggleKeys(c, id, params) {
  comeToClip(c);
  const e = effectOf(c, id);
  const t = adjustTime(c);
  if (keyAt(e, params[0].key, t)) {
    changeEffects(c, withKeysAt(c.effects, id, params, t));
    return;
  }
  changeEffects(
    c,
    params.reduce((list, p) => withKey(list, id, p.key, t, valueAt(e, p, t)), c.effects),
  );
}

// `params`: the controls it is for, if it isn't this one alone.
function keyButton(c, id, p, params = [p]) {
  const b = sayAs(make('button', 'fx-key'), `Keyframe for ${p.label}`);
  b.title = 'Keyframe: click to set or remove one at the playhead · right-click for more';
  b.addEventListener('click', () => toggleKeys(c, id, params));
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
      action: () => toggleKeys(c, id, [p]),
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

// The menu of one keyframe, the ith of these controls.
function easeMenu(ev, c, id, params, i) {
  ev.preventDefault();
  ev.stopPropagation();
  const k = keysOf(effectOf(c, id), params[0].key)[i];
  const change = (fn) => changeEffects(c, withKeysAt(c.effects, id, params, k.t, fn));
  const everywhere = () =>
    changeEffects(
      c,
      params.reduce((list, p) => {
        const keys = keysOf(effectOf(c, id), p.key).map((x) => ({ ...x, ease: k.ease }));
        return withKeys(list, id, p.key, keys);
      }, c.effects),
    );
  openMenu(ev.clientX, ev.clientY, [
    { heading: 'On to the next keyframe' },
    ...EASES.map(([ease, label]) => ({
      label,
      checked: k.ease === ease,
      action: () => change((x) => ({ ...x, ease })),
    })),
    { line: true },
    { label: 'Use for all of these', action: everywhere },
    { label: 'Remove keyframe', action: () => change(null) },
  ]);
}
