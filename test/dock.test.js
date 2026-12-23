'use strict';
// The panel layout as plain data (src/app/panels/dock.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const dock = load('panels/dock.js', [
  'DOCK_LAYOUTS',
  'dockPanels',
  'dockFind',
  'dockRemove',
  'dockPlace',
  'dockRestore',
  'dockCheck',
  'dockShape',
  'dockRenew',
  'DOCK_WAS',
  'dockCorner',
  'dockKeepBorders',
]);
const { DOCK_LAYOUTS, dockPanels, dockFind, dockRemove, dockPlace, dockRestore, dockCheck } = dock;

const ALL = ['effects', 'fx', 'media', 'timeline', 'viewer'];
const sizesOk = (n) =>
  n.tabs ||
  (Math.abs(n.sizes.reduce((a, b) => a + b, 0) - 1) < 1e-9 &&
    n.sizes.length === n.kids.length &&
    n.kids.every(sizesOk));

// Sound, Mixer, Loudness, Color, Looks and Scopes only show in their own layouts to begin with; they can be opened in any.
const EXTRA = { Sound: ['loudness', 'mixer', 'sound'], Color: ['grade', 'looks', 'scopes'] };
const panelsOf = (name) => [...ALL, ...(EXTRA[name] || [])].sort();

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

test('the mixer opens beside the timeline', () => {
  const t = dockRestore(DOCK_LAYOUTS.Edit(), 'mixer');
  assert.ok(dock.dockShape(t).includes('timeline|mixer'), dock.dockShape(t));
  assert.deepStrictEqual(plain(dockFind(dockRestore(t, 'loudness'), 'loudness').tabs), ['mixer', 'loudness']);
});

// The Edit layout as it was in 0.7.0, with a border dragged.
const group = (...tabs) => ({ tabs, active: tabs[0] });
const oldEdit = (viewer = group('viewer')) => ({
  split: 'col',
  sizes: [0.5, 0.5],
  kids: [
    { split: 'row', sizes: [0.3, 0.5, 0.2], kids: [group('effects'), viewer, group('fx')] },
    { split: 'row', sizes: [0.2, 0.8], kids: [group('media'), group('timeline')] },
  ],
});

test('Adjust is right beside Effects', () => {
  assert.ok(dock.dockShape(DOCK_LAYOUTS.Edit()).includes('effects|fx|viewer'));
});

test('in the Sound space, what Edit has too stays where it is', () => {
  const [edit, sound] = ['Edit', 'Sound'].map((name) => DOCK_LAYOUTS[name]());
  assert.deepStrictEqual(plain(sound.sizes), plain(edit.sizes));
  const starts = (row, n) => plain([row.sizes.slice(0, n), row.kids.slice(0, n)]);
  assert.deepStrictEqual(starts(sound.kids[0], 2), starts(edit.kids[0], 2));
  assert.deepStrictEqual(starts(sound.kids[1], 1), starts(edit.kids[1], 1));
});

test('someone still on an old ready-made layout gets its new form', () => {
  assert.deepStrictEqual(plain(dock.dockRenew(oldEdit(), 'Edit')), plain(DOCK_LAYOUTS.Edit()));
  const withSound = dock.dockRenew(oldEdit(group('viewer', 'sound')), 'Edit');
  assert.deepStrictEqual(plain(dockFind(withSound, 'sound')), { tabs: ['viewer', 'sound'], active: 'viewer' });
});

test('a layout someone arranged by hand is left alone', () => {
  const moved = dockPlace(oldEdit(), 'media', 'effects', 'center');
  assert.strictEqual(dock.dockRenew(moved, 'Edit'), moved);
  const mine = oldEdit();
  assert.strictEqual(dock.dockRenew(mine, 'My own'), mine);
});

test('no ready-made layout is still in a form listed as old', () => {
  for (const [name, was] of Object.entries(dock.DOCK_WAS))
    assert.ok(!was.includes(dock.dockShape(DOCK_LAYOUTS[name]())), name);
});

// Where each panel is, as shares of the window: { effects: { x, y, w, h }, ... }
function places(node, at = { x: 0, y: 0, w: 1, h: 1 }, all = {}) {
  for (const p of node.tabs || []) all[p] = at;
  let done = 0;
  (node.kids || []).forEach((k, i) => {
    const s = node.sizes[i];
    if (node.split === 'row') places(k, { ...at, x: at.x + done * at.w, w: at.w * s }, all);
    else places(k, { ...at, y: at.y + done * at.h, h: at.h * s }, all);
    done += s;
  });
  return all;
}
const near = (a, b) => Object.keys(a).every((k) => Math.abs(a[k] - b[k]) < 1e-9);

test('nothing moves on the way into the Color space and back, wherever the borders are', () => {
  const edit = DOCK_LAYOUTS.Edit();
  edit.sizes = [0.7, 0.3];
  edit.kids[0].sizes = [0.25, 0.3, 0.45];
  const color = dock.dockKeepBorders(DOCK_LAYOUTS.Color(), edit);
  for (const p of ALL) assert.ok(near(places(color)[p], places(edit)[p]), p);
  const back = dock.dockKeepBorders(DOCK_LAYOUTS.Edit(), color);
  for (const p of ALL) assert.ok(near(places(back)[p], places(edit)[p]), p);
});

test('a border is only kept where the same panels are before it', () => {
  const mine = dockPlace(DOCK_LAYOUTS.Edit(), 'viewer', 'effects', 'left', 0.8);
  const color = dock.dockKeepBorders(DOCK_LAYOUTS.Color(), mine);
  assert.deepStrictEqual(plain(color.kids[0].sizes), plain(DOCK_LAYOUTS.Color().kids[0].sizes));
  const tall = DOCK_LAYOUTS.Color();
  assert.strictEqual(dock.dockKeepBorders(tall, DOCK_LAYOUTS.Vertical()), tall);
  // One more part at the end of a row: it shares what the last one had.
  const four = dockPlace(DOCK_LAYOUTS.Edit(), 'sound', 'viewer', 'left', 0.5);
  const edit = DOCK_LAYOUTS.Edit();
  edit.kids[0].sizes = [0.3, 0.3, 0.4];
  const [a, b, c, d] = dock.dockKeepBorders(four, edit).kids[0].sizes;
  assert.ok(near([0.3, 0.3, 0.2, 0.2], [a, b, c, d]));
});

test('the top left corner is where the way out of a space is', () => {
  assert.ok(dock.dockCorner(DOCK_LAYOUTS.Color()).tabs.includes('looks'));
  assert.ok(dock.dockCorner(DOCK_LAYOUTS.Sound()).tabs.includes('effects'));
});
