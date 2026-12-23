'use strict';
// Every look there is to put on a clip: grades people kept, grades that come with the
// app, and look files (lut-shelf.js). A look is { key, name, group, effects(list) }:
// `effects` gives a clip's effects with the look on. No page elements here
// (test/looks-list.test.js).

const GRADES_KEY = 'wavecut.grades';
const STARS_KEY = 'wavecut.starred-looks';

// Grades that come with the app: { name: [[effect, settings], …] }.
const READY_GRADES = {
  'Clean and bright': [
    ['curves', { all: '0 0, 25 23, 60 68, 100 100' }],
    ['wheels', { saturation: 10, alX: 4 }],
  ],
  'Soft film': [
    ['wheels', { shX: 16, shY: -8, hlX: -18, hlY: 10, saturation: -8 }],
    ['curves', { all: '0 7, 25 24, 75 79, 100 95' }],
  ],
  'Teal and amber': [
    ['wheels', { shX: 34, shY: -30, mdX: -8, mdY: 6, hlX: -30, hlY: 22, contrast: 16 }],
    ['huecurves', { sat: '4 60, 30 40, 50 58, 80 42' }],
  ],
  'Golden hour': [
    ['wheels', { mdX: -26, mdY: 14, hlX: -36, hlY: 14, alL: 4, saturation: 6 }],
    ['curves', { all: '0 3, 30 30, 70 77, 100 98' }],
  ],
  'Cold morning': [
    ['wheels', { shX: 24, shY: -10, mdX: 18, mdY: -8, hlX: 8, saturation: -18 }],
    ['curves', { all: '0 5, 50 52, 100 97' }],
  ],
  'Night blue': [
    ['wheels', { alL: -26, shX: 40, shY: -12, mdX: 26, mdY: -8, saturation: -22, contrast: 18 }],
    ['curves', { blue: '0 6, 50 53, 100 96' }],
  ],
  'Old print': [
    ['curves', { all: '0 10, 25 27, 75 78, 100 92', red: '0 4, 100 100', blue: '0 10, 100 84' }],
    ['wheels', { saturation: -20 }],
  ],
  'Neon street': [
    ['wheels', { shX: 40, shY: 12, hlX: 18, hlY: 24, contrast: 26, saturation: 18 }],
    ['huecurves', { hue: '12 46, 50 54, 80 47' }],
  ],
  'Silver and steel': [['wheels', { saturation: -58, contrast: 34, shX: 14, shY: -6, hlL: 6 }]],
  'Black and white': [
    ['wheels', { saturation: -100, contrast: 24 }],
    ['curves', { all: '0 0, 25 21, 75 81, 100 100' }],
  ],
};

function readKept(key, empty) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? empty;
  } catch {
    return empty;
  }
}

// Grades people kept: { name: [steps without ids] }. They stay on this computer.
const ownGrades = {
  all: () => readKept(GRADES_KEY, {}),
  put(name, steps) {
    const all = this.all();
    if (steps) all[name] = steps;
    else delete all[name];
    localStorage.setItem(GRADES_KEY, JSON.stringify(all));
  },
};

const starredLooks = () => new Set(readKept(STARS_KEY, []));
function starLook(key) {
  const stars = starredLooks();
  if (!stars.delete(key)) stars.add(key);
  localStorage.setItem(STARS_KEY, JSON.stringify([...stars]));
}

// A whole grade in place of the clip's. How its camera's log is read stays, unless the
// grade says so itself.
function withWholeGrade(effects, steps) {
  const known = steps.filter((e) => EFFECT_BY_TYPE.has(e.type));
  const reads = (e) => e.type === 'cameralog';
  const kept = known.some(reads) ? [] : effects.filter(reads);
  return withGrade(effects, [...kept, ...copiedSteps(known, 0)]);
}

// A look file on a clip: in the Look File step it has, or in a new one at the end.
function withLookFile(effects, id) {
  const old = effects.find((e) => e.type === 'lut');
  if (!old) return withGrade(effects, [...gradeOf(effects), makeEffect('lut', { look: id })]);
  const put = effects.map((e) => (e === old ? { ...e, on: true } : e));
  return withKeys(put, old.id, 'look', [], id);
}

// All of them in their groups: [[group, looks], …], those starred first. `find`: words
// their names or groups must have.
function lookGroups(files, find = '') {
  const grade = (group, own) => (name, steps) => ({
    key: `${own ? 'own' : 'ready'}:${name}`,
    name,
    group,
    own,
    effects: (list) => withWholeGrade(list, steps),
  });
  const ready = Object.entries(READY_GRADES).map(([name, steps]) => {
    const made = steps.map(([type, params]) => ({ type, on: true, params }));
    return grade('Ready-made', false)(name, made);
  });
  const own = Object.entries(ownGrades.all()).map(([name, steps]) => grade('Yours', true)(name, steps));
  const luts = files.map((l) => ({
    key: `file:${l.id}`,
    name: l.name,
    group: l.folder || 'Look files',
    file: l.id,
    effects: (list) => withLookFile(list, l.id),
  }));
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const all = [...own, ...ready, ...luts].filter((l) =>
    words.every((w) => `${l.name} ${l.group}`.toLowerCase().includes(w)),
  );
  const stars = starredLooks();
  const starred = all.filter((l) => stars.has(l.key));
  const groups = [...new Set(all.map((l) => l.group))].map((g) => [g, all.filter((l) => l.group === g)]);
  return [...(starred.length ? [['Starred', starred]] : []), ...groups];
}
