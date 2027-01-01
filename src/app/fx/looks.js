'use strict';
// Looks: an effect's settings by name. Some come with the app (looks/), and people
// can save their own, which stay on this computer for every project. No page
// elements here; the row that picks them is in look-row.js.

const LOOKS_KEY = 'effect-presets';
const PLAIN_LOOK = 'Standard'; // the settings an effect starts with

const ownLooks = {
  all: null, // { effect: { name: values } }
  read() {
    if (this.all) return this.all;
    try {
      this.all = JSON.parse(localStorage.getItem(LOOKS_KEY)) || {};
    } catch {
      this.all = {};
    }
    return this.all;
  },
  // Saves these values under a name; without values, forgets the name.
  put(type, name, values) {
    const mine = { ...this.read()[type] };
    if (values) mine[name] = values;
    else delete mine[name];
    this.all = { ...this.all, [type]: mine };
    localStorage.setItem(LOOKS_KEY, JSON.stringify(this.all));
  },
};

// Transitions have theirs under 'transition/…' (transition-settings.js).
const readyLooks = (type) =>
  type.startsWith(TRANSITION_LOOK)
    ? TRANSITION_LOOKS[type.slice(TRANSITION_LOOK.length)]
    : SOUND_LOOKS[type] || PICTURE_LOOKS[type] || LAYER_LOOKS[type];

// Every look of an effect, as [{ name, values, own }]: the standard one first.
function looksOf(type) {
  const ready = readyLooks(type) || {};
  const mine = ownLooks.read()[type] || {};
  const list = (looks, own) => Object.entries(looks).map(([name, values]) => ({ name, values, own }));
  return [{ name: PLAIN_LOOK, values: {}, own: false }, ...list(ready, false), ...list(mine, true)];
}

// The controls a look is about: never what a layer says or where it is, and blend
// and area only in looks people saved.
const lookParams = (type, look) => lookedUp(type).params.filter((p) => !p.keep && (look.own || !p.extra));

// What to save as a look of an effect: its settings, but not what is about this clip.
const lookValues = (e) =>
  Object.fromEntries(Object.entries(e.params).filter(([key]) => !effectParam(e.type, key)?.keep));

// The effect with a look put on. Controls with keyframes keep them.
function withLook(e, look) {
  const params = { ...e.params };
  for (const p of lookParams(e.type, look)) if (!isKeyed(e, p.key)) params[p.key] = look.values[p.key] ?? p.v;
  return { ...e, params };
}

const wearsLook = (e, look) =>
  lookParams(e.type, look).every((p) => isKeyed(e, p.key) || (e.params[p.key] ?? p.v) === (look.values[p.key] ?? p.v));

// The look an effect has right now, or undefined if its settings are its own.
function currentLook(e) {
  const fits = (look) => wearsLook(e, look);
  const looks = looksOf(e.type);
  return looks.filter((l) => l.own).find(fits) || looks.find(fits);
}

// The look before (-1) or after (1) the present one, going round.
function nextLook(e, step) {
  const looks = looksOf(e.type);
  const now = currentLook(e);
  const i = now ? looks.findIndex((l) => l.name === now.name && l.own === now.own) : step > 0 ? -1 : 0;
  return looks[(i + step + looks.length) % looks.length];
}
