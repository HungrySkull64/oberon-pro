'use strict';
// Style kits: taking the style out of an edit, putting it on another, and reading kits
// that may come from someone else (src/app/style-kit/kit.js).
const test = require('node:test');
const assert = require('node:assert');
const { load, plain } = require('./window-script');
const files = require('./effect-files');

const project = { w: 1920, h: 1080, fps: 30, kit: null };
const w = load(
  [
    ...files,
    ...['timeline/speed.js', 'color/grade.js', 'color/look-list.js', 'shapes/made.js', 'fx/clip-pair.js'],
    ...['captions/captions.js', 'project/effect-values.js', 'project/project-file.js', 'style-kit/kit.js'],
  ],
  [
    ...['kitFrom', 'dressClips', 'kitCaptionParams', 'gradeKey', 'readKit', 'makeEffect', 'withKey', 'MADE_MEDIA'],
    ...['EFFECT_BY_TYPE', 'fittingEffect', 'madeEffect', 'KIT_COLORS'],
  ],
  { project, localStorage: { getItem: () => null, setItem() {} } },
);
const film = { kind: 'video', name: 'a.mp4', info: { video: {} } };
const how = { frame: { w: 1920, h: 1080 }, length: 'short' };
let id = 1;
const clip = (m, effects, more) => ({ id: id++, m, track: 'V1', start: 0, in: 0, out: 2, effects, ...more });
const text = (params, more) => clip(w.MADE_MEDIA, [w.makeEffect('text', params)], more);
const caption = (params, own) => text(params, { caption: { said: [], own } });
const shape = (params) => clip(w.MADE_MEDIA, [w.makeEffect('shape', params)]);
const filmed = (...effects) =>
  clip(
    film,
    effects.map(([type, params]) => w.makeEffect(type, params)),
  );
const looks = (c) => plain(w.madeEffect(c).params);
const known = { effect: (t) => w.EFFECT_BY_TYPE.has(t), fitting: w.fittingEffect };
const dress = (clips, kit, more = {}) =>
  plain(w.dressClips(clips, kit, { captionParams: {}, shapes: [{}], grades: new Set([w.gradeKey([])]), ...more }));

const edit = () => [
  text({ words: 'One', font: 'Georgia', tone: '#ff0000', size: 200, x: 40 }),
  text({ words: 'Two', font: 'Georgia', tone: '#ff0000', size: 200, x: 90 }),
  text({ words: 'Three', font: 'Impact' }),
  caption({ words: 'so here', say: 'box', sayMove: 'pop', sayTone: '#00ff00', y: 300, size: 90 }),
  shape({ shape: 'star', tone: '#0000ff', w: 90 }),
  filmed(['cameralog', {}], ['wheels', { contrast: 20 }]),
  filmed(['blur', {}]),
];

test('a kit holds how things look, and nothing of what they say or where titles are', () => {
  const kit = plain(w.kitFrom('Mine', edit(), [], how));
  assert.strictEqual(kit.text.params.font, 'Georgia', 'what most texts have');
  assert.strictEqual(kit.text.params.size, 200);
  const { say, sayMove, y } = kit.captions.params;
  assert.deepStrictEqual([say, sayMove, y], ['box', 'pop', 300]);
  for (const key of ['words', 'x', 'use', 'reel', 'stuckAt']) assert.ok(!(key in kit.text.params), key);
  for (const key of ['shape', 'w']) assert.ok(!(key in kit.shape.params), key);
  assert.deepStrictEqual(
    kit.grade.map((e) => [e.type, e.id]),
    [['wheels', undefined]],
    'how the camera is read stays behind',
  );
  for (const color of ['#ff0000', '#00ff00', '#0000ff']) assert.ok(kit.colors.includes(color), color);
  assert.ok(!kit.colors.includes('#0b0b12'), 'not the color of a box nobody sees');
});

test('what is picked counts more than what there is most of', () => {
  const clips = edit();
  assert.strictEqual(w.kitFrom('Mine', clips, [clips[2]], how).text.params.font, 'Impact');
});

test('an edit without a style gives no kit', () => {
  assert.strictEqual(w.kitFrom('Mine', [filmed(['blur', {}])], [], how), null);
});

test('putting it on keeps words, places, title sizes and keyframes', () => {
  const kit = w.kitFrom('Mine', edit(), [], how);
  const title = text({ words: 'Hi', x: 7, size: 60 });
  title.effects = w.withKey(title.effects, title.effects[0].id, 'tone', 1, '#123456');
  const before = title.effects;
  assert.strictEqual(dress([title], kit).texts, 1);
  const { words, x, size, font, tone } = looks(title);
  assert.deepStrictEqual([words, x, size, font, tone], ['Hi', 7, 60, 'Georgia', '#ffffff']);
  assert.ok(title.effects !== before && title.effects[0].keys.tone.length === 1);
});

test('captions and shapes with a style of their own keep it', () => {
  const kit = w.kitFrom('Mine', edit(), [], how);
  const clips = [caption({ words: 'a' }), caption({ words: 'b' }, true), shape({}), shape({ tone: '#111111' })];
  const done = dress(clips, kit, { captionParams: { say: 'box' } });
  assert.deepStrictEqual([done.captions, done.shapes, done.texts], [1, 1, 0]);
  assert.deepStrictEqual(
    clips.slice(0, 2).map((c) => looks(c).say),
    ['box', 'all'],
  );
  assert.deepStrictEqual(
    clips.slice(2).map((c) => looks(c).tone),
    ['#0000ff', '#111111'],
  );
});

test('a grade made by hand stays, one that came from a click is replaced', () => {
  const kit = w.kitFrom('Mine', edit(), [], how);
  const old = ['curves', { all: '0 5, 100 95' }];
  const clips = [filmed(['cameralog', {}], ['blur', {}]), filmed(old), filmed(['wheels', { contrast: 3 }])];
  const grades = new Set([w.gradeKey([]), w.gradeKey([{ type: old[0], on: true, params: old[1] }])]);
  const done = dress(clips, kit, { grades });
  assert.deepStrictEqual([done.clips, done.byHand], [2, 1]);
  assert.deepStrictEqual(
    clips.map((c) => plain(c.effects.map((e) => e.type))),
    [['cameralog', 'wheels', 'blur'], ['wheels'], ['wheels']],
  );
  assert.strictEqual(clips[2].effects[0].params.contrast, 3);
  assert.notStrictEqual(clips[0].effects[1].id, clips[1].effects[0].id);
});

test('captions keep their place in a frame of another shape, and suit their length', () => {
  const kit = { ...how, captions: { params: { x: 96, y: 270, wide: 960, size: 100, say: 'box' } } };
  const sizes = { short: 108, line: 54 };
  const tall = plain(w.kitCaptionParams(kit, { w: 1080, h: 1920 }, sizes, 'line'));
  assert.deepStrictEqual(tall, { say: 'box', x: 54, y: 480, wide: 540, size: 50 });
});

test('a kit survives being saved, and broken parts of one are left out', () => {
  const kit = plain(w.kitFrom('Mine', edit(), [], how));
  assert.deepStrictEqual(plain(w.readKit(kit, known)), kit);
  for (const bad of [null, 7, [], {}, { name: '  ' }, { name: 5 }]) assert.strictEqual(w.readKit(bad, known), null);
  const odd = w.readKit(
    {
      ...{ name: 'x'.repeat(99), frame: { w: 0, h: 'a' }, length: 'toString' },
      text: { type: 'shape', params: {} },
      captions: { type: 'text', params: { size: 'big', tone: 'url(x)' } },
      shape: 'star',
      grade: [{ type: 'wheels', params: { contrast: 'NaN' } }, { type: 'blur', params: {} }, { type: 'nope' }, null],
      colors: ['#ff0000', 'red', 3, ...Array(20).fill('#00ff00')],
    },
    known,
  );
  const { name, frame, length, ...rest } = plain(odd);
  assert.deepStrictEqual([name.length, frame, length], [40, { w: 1920, h: 1080 }, 'short']);
  assert.deepStrictEqual([rest.text, rest.shape], [null, null]);
  assert.deepStrictEqual(rest.captions.params, { size: 140, tone: '#ffffff' });
  assert.deepStrictEqual(
    rest.grade.map((e) => [e.type, e.params.contrast]),
    [['wheels', 0]],
  );
  assert.strictEqual(rest.colors.length, w.KIT_COLORS);
});
