'use strict';
// Which half of a linked picture and sound pair an effect goes on.
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');

const kinds = { blur: 'video', glow: 'video', echo: 'audio', volume: 'audio' };
const names = ['tl', 'takesEffects', 'clipForEffect', 'adjustedClips', 'countClips', 'pastedEffects'];
const files = ['timeline/tracks.js', 'timeline/timeline.js', 'timeline/links.js', 'fx/clip-pair.js'];
const around = { EFFECT_BY_TYPE: new Map(Object.entries(kinds).map(([type, kind]) => [type, { kind }])) };
const w = load(files, names, around);

const m = { name: 'a.mp4', info: { audio: {} } };
const fx = (...types) => types.map((type) => ({ type }));
const clip = (id, track, more = {}) => ({ id, track, m, start: 0, in: 0, out: 5, effects: [], ...more });
const pair = () => [clip(1, 'V1', { use: 'video', link: 7 }), clip(2, 'A1', { use: 'audio', link: 7 })];
const types = (effects) => plain(effects.map((e) => e.type));

test('effects go to the half they are for', () => {
  const [picture, sound] = (w.tl.clips = pair());
  assert.strictEqual(w.clipForEffect(picture, 'audio'), sound);
  assert.strictEqual(w.clipForEffect(sound, 'video'), picture);
  assert.strictEqual(w.clipForEffect(picture, 'video'), picture);
  assert.strictEqual(w.clipForEffect(sound, 'transition'), sound);
});

test('a half on its own refuses the other kind; a whole clip takes both', () => {
  const alone = clip(1, 'V1', { use: 'video' });
  w.tl.clips = [alone];
  assert.strictEqual(w.clipForEffect(alone, 'audio'), alone);
  assert.strictEqual(w.takesEffects(alone, 'audio'), false);
  const whole = clip(2, 'V1');
  assert.ok(w.takesEffects(whole, 'video') && w.takesEffects(whole, 'audio'));
  assert.strictEqual(w.takesEffects(clip(3, 'V1', { m: { name: 'still', info: {} } }), 'audio'), false);
});

test('Adjust shows one clip or a linked pair, picture first', () => {
  const [picture, sound] = pair();
  const other = clip(3, 'V1');
  w.tl.clips = [sound, picture, other];
  const shown = (...ids) => {
    w.tl.selected = new Set(ids);
    return plain(w.adjustedClips().map((c) => c.id));
  };
  assert.deepStrictEqual(shown(1, 2), [1, 2]);
  assert.deepStrictEqual(shown(2), [2]);
  assert.deepStrictEqual(shown(1, 3), []);
  assert.deepStrictEqual(shown(), []);
  assert.strictEqual(w.countClips(w.tl.clips), 2);
});

test('pasting gives each half its own kind and leaves the rest alone', () => {
  const [picture, sound] = pair();
  picture.effects = fx('blur');
  sound.effects = fx('echo');
  const [p2, s2] = pair();
  p2.effects = fx('glow');
  s2.effects = fx('volume');
  assert.deepStrictEqual(types(w.pastedEffects(p2, [picture, sound])), ['blur']);
  assert.deepStrictEqual(types(w.pastedEffects(s2, [picture, sound])), ['echo']);
  assert.deepStrictEqual(types(w.pastedEffects(s2, [picture])), ['volume']);
  assert.deepStrictEqual(types(w.pastedEffects(clip(5, 'V1'), [picture, sound])), ['blur', 'echo']);
});
