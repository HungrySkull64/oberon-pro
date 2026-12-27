'use strict';
// A clip's grade as steps, the looks to put on it, and look files made from it
// (src/app/color/grade.js, look-list.js, cube-file.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const files = require('./effect-files');

const kept = new Map();
const localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
const g = load(
  [...files, 'color/grade.js', 'color/look-list.js', 'color/cube-file.js'],
  [
    ...['gradeOf', 'withGrade', 'withoutGrade', 'movedStep', 'copiedSteps', 'forLookFile', 'withTitle', 'stepName'],
    ...['lookGroups', 'ownGrades', 'starLook', 'READY_GRADES', 'withLookFile', 'withWholeGrade'],
    ...['everyColor', 'cubeText', 'readCube', 'lutTable', 'makeEffect', 'withKey', 'effectParam'],
  ],
  { btoa, atob, localStorage },
);
const list = (...types) => types.map((t) => g.makeEffect(t));
const types = (effects) => plain(effects.map((e) => e.type));

test('a grade is the color effects of a clip, and moves as one', () => {
  const effects = list('transform', 'wheels', 'blur', 'curves', 'glow');
  assert.deepStrictEqual(types(g.gradeOf(effects)), ['wheels', 'curves']);
  assert.deepStrictEqual(types(g.withGrade(effects, list('lut'))), ['transform', 'lut', 'blur', 'glow']);
  assert.deepStrictEqual(types(g.withGrade(list('blur'), list('lut'))), ['blur', 'lut']);
  assert.deepStrictEqual(types(g.withoutGrade(effects)), ['transform', 'blur', 'glow']);
});

test('steps move past each other, not past the ends', () => {
  const effects = list('wheels', 'blur', 'curves', 'lut');
  const [wheels, , curves, lut] = effects;
  assert.deepStrictEqual(types(g.gradeOf(g.movedStep(effects, wheels.id, 1))), ['curves', 'wheels', 'lut']);
  assert.deepStrictEqual(types(g.gradeOf(g.movedStep(effects, lut.id, -1))), ['wheels', 'lut', 'curves']);
  assert.strictEqual(g.movedStep(effects, wheels.id, -1), effects);
  assert.strictEqual(g.movedStep(effects, lut.id, 1), effects);
  assert.strictEqual(curves.type, 'curves');
});

test('a copied grade takes the values of the moment, with ids of its own', () => {
  let effects = list('wheels');
  const { id } = effects[0];
  effects = g.withKey(effects, id, 'contrast', 0, 0);
  effects = g.withKey(effects, id, 'contrast', 2, 80);
  const [copy] = g.copiedSteps(effects, 1);
  assert.strictEqual(copy.params.contrast, 40);
  assert.ok(!copy.keys && copy.id !== id);
});

test('a step can be given a name, and gets its own back', () => {
  const effects = list('picked');
  const named = g.withTitle(effects, effects[0].id, 'Her jacket');
  assert.strictEqual(g.stepName(named[0]), 'Her jacket');
  assert.deepStrictEqual(plain(g.withTitle(named, effects[0].id)), plain(effects));
});

test('looks: ready-made, kept and from files, those starred first', () => {
  for (const steps of Object.values(g.READY_GRADES))
    for (const [type, values] of steps)
      for (const key of Object.keys(values)) assert.ok(g.effectParam(type, key), `${type} ${key}`);
  g.ownGrades.put('Wedding', plain(g.copiedSteps(list('wheels', 'curves'), 0)));
  g.starLook('own:Wedding');
  const names = (groups) => plain(groups.map(([name, looks]) => [name, looks.length]));
  const luts = [
    { id: 'a', name: 'Kodak', folder: 'Prints' },
    { id: 'b', name: 'Loose' },
  ];
  assert.deepStrictEqual(names(g.lookGroups(luts)), [
    ['Starred', 1],
    ['Yours', 1],
    ['Ready-made', Object.keys(g.READY_GRADES).length],
    ['Prints', 1],
    ['Look files', 1],
  ]);
  assert.deepStrictEqual(names(g.lookGroups(luts, 'prints kod')), [['Prints', 1]]);
  g.ownGrades.put('Wedding', null);
  assert.ok(!g.lookGroups([]).some(([name]) => name === 'Yours' || name === 'Starred'));
});

test('a whole look replaces the grade, but not how the camera is read', () => {
  const effects = list('cameralog', 'wheels', 'blur');
  assert.deepStrictEqual(types(g.withWholeGrade(effects, list('curves'))), ['cameralog', 'curves', 'blur']);
  assert.deepStrictEqual(types(g.withWholeGrade(effects, list('cameralog'))), ['cameralog', 'blur']);
});

test('a look file goes in the step there is, or in a new last one', () => {
  const once = g.withLookFile(list('wheels', 'blur'), 'one');
  assert.deepStrictEqual(types(once), ['wheels', 'lut', 'blur']);
  const twice = g.withLookFile(once, 'two');
  assert.deepStrictEqual(types(twice), types(once));
  assert.strictEqual(twice[1].params.look, 'two');
});

test('what a look file can’t hold is named', () => {
  const [wheels, curves, off] = list('wheels', 'curves', 'mono');
  curves.params.area = 'oval';
  off.on = false;
  const { steps, left } = g.forLookFile([wheels, curves, off]);
  assert.deepStrictEqual([types(steps), plain(left)], [['wheels'], ['Curves']]);
});

test('a look file written is read back the same', async () => {
  const colors = g.everyColor(5).map((v, i) => (i % 4 === 0 ? 1 - v : v));
  const look = await g.readCube(Buffer.from(g.cubeText('My "look"', 5, colors)), 'x');
  assert.deepStrictEqual(plain(look.size), [5, 5, 5]);
  const back = g.lutTable(look).data();
  colors.forEach((v, i) => assert.ok(Math.abs(back[i] - v) < 1e-4, `at ${i}`));
});
