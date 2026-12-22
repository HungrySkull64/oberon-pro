'use strict';
// The panel layout as plain data (src/app/panels/dock.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const { DOCK_LAYOUTS, dockPanels, dockFind, dockRemove, dockPlace, dockRestore, dockCheck } = load('panels/dock.js', [
  'DOCK_LAYOUTS',
  'dockPanels',
  'dockFind',
  'dockRemove',
  'dockPlace',
  'dockRestore',
  'dockCheck',
]);

const ALL = ['effects', 'fx', 'media', 'timeline', 'viewer'];
const sizesOk = (n) =>
  n.tabs ||
  (Math.abs(n.sizes.reduce((a, b) => a + b, 0) - 1) < 1e-9 &&
    n.sizes.length === n.kids.length &&
    n.kids.every(sizesOk));

// Only the Sound layout starts with the Sound panel showing; it can be opened in any.
const panelsOf = (name) => (name === 'Sound' ? [...ALL, 'sound'].sort() : ALL);

test('every built-in layout holds each of its panels once', () => {
  for (const [name, make] of Object.entries(DOCK_LAYOUTS)) {
    assert.deepStrictEqual(plain(dockPanels(make())).sort(), panelsOf(name));
    assert.ok(sizesOk(make()));
  }
});

test('media sits at the bottom left by default', () => {
  const bottom = DOCK_LAYOUTS.Edit().kids[1];
  assert.deepStrictEqual(plain(bottom.kids[0].tabs), ['media']);
});

test('moving any panel anywhere never loses or repeats one', () => {
  const sides = ['center', 'left', 'right', 'top', 'bottom'];
  const places = [...ALL, null].flatMap((target) => sides.map((side) => ({ target, side })));
  const possible = places.filter(({ target, side }) => target || side !== 'center');
  for (const [name, make] of Object.entries(DOCK_LAYOUTS)) {
    for (const panel of ALL) {
      for (const { target, side } of possible) {
        const t = dockPlace(make(), panel, target, side);
        assert.deepStrictEqual(plain(dockPanels(t)).sort(), panelsOf(name), `${panel} ${side} of ${target}`);
        assert.ok(sizesOk(t));
      }
    }
  }
});

test('dropping onto the middle makes a tab and brings it forward', () => {
  const g = dockFind(dockPlace(DOCK_LAYOUTS.Edit(), 'effects', 'fx', 'center'), 'fx');
  assert.deepStrictEqual(plain(g), { tabs: ['fx', 'effects'], active: 'effects' });
});

test('a tab can be split off from its own group', () => {
  const t = dockPlace(DOCK_LAYOUTS.Simple(), 'fx', 'fx', 'right');
  assert.deepStrictEqual(plain(dockFind(t, 'fx').tabs), ['fx']);
});

test('hiding and restoring a panel', () => {
  const t = dockRemove(DOCK_LAYOUTS.Edit(), 'media');
  assert.strictEqual(dockFind(t, 'media'), null);
  assert.deepStrictEqual(plain(dockPanels(dockRestore(t, 'media'))).sort(), ALL);
  const bare = ['media', 'effects', 'fx'].reduce((x, p) => dockRemove(x, p), DOCK_LAYOUTS.Edit());
  assert.deepStrictEqual(plain(dockPanels(dockRestore(bare, 'fx'))).sort(), ['fx', 'timeline', 'viewer']);
});

test('damaged or outdated saved layouts', () => {
  const need = ['viewer', 'timeline'];
  assert.strictEqual(dockCheck(null, ALL, need), null);
  assert.strictEqual(dockCheck({ split: 'row', sizes: [1], kids: [] }, ALL, need), null);
  assert.strictEqual(dockCheck({ tabs: ['viewer'] }, ALL, need), null); // no timeline
  const t = dockCheck(
    {
      split: 'row',
      sizes: [1, 1, 2],
      kids: [{ tabs: ['viewer', 'gone'] }, { tabs: ['timeline'] }, { tabs: ['viewer'] }],
    },
    ALL,
    need,
  );
  assert.deepStrictEqual(plain(dockPanels(t)), ['viewer', 'timeline']);
});

test('the Sound panel opens as a tab beside the preview', () => {
  const t = dockRestore(DOCK_LAYOUTS.Edit(), 'sound');
  assert.deepStrictEqual(plain(dockFind(t, 'sound').tabs), ['viewer', 'sound']);
});
