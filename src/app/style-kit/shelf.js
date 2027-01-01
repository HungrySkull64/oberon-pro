'use strict';
// The style kits kept on this computer, and using one in the project (kit.js).

const KITS_KEY = 'style-kits';

const kitShelf = {
  all: null, // in the order they were kept
  read() {
    this.all ||= thingsIn(readKept(KITS_KEY, []))
      .map((kit) => readKit(kit, KNOWN_PARTS))
      .filter(Boolean);
    return this.all;
  },
  // Keeps a kit, in place of one with the same name.
  put(kit) {
    const all = this.read();
    const i = all.findIndex((k) => k.name === kit.name);
    this.save(i < 0 ? [...all, kit] : all.with(i, kit));
  },
  forget(name) {
    this.save(this.read().filter((k) => k.name !== name));
  },
  save(all) {
    localStorage.setItem(KITS_KEY, JSON.stringify(all));
    this.all = all;
  },
};

const howMany = (n, one) => (n ? [`${n} ${one}${n > 1 ? 's' : ''}`] : []);
const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join(''));

// Keeps the style of the edit on stage under a name, and uses that kit here from now on.
function keepKit(name) {
  const kit = kitFrom(name, tl.clips, selectedClips(), { frame: unitFrame(project), length: captionHow.length });
  if (!kit) {
    setStatusHint('There is no style here yet. Add text, captions, a shape or a color look first');
    return;
  }
  // Its look files must outlast this project.
  for (const id of lutsUsed(kit.grade)) if (lutShelf.has(id)) shelveLut(lutShelf.get(id), true);
  kitShelf.put(kit);
  commit();
  project.kit = kit;
  lookChanged();
  const parts = [
    ...(kit.text ? ['text'] : []),
    ...(kit.captions ? ['captions'] : []),
    ...(kit.shape ? ['shapes'] : []),
    ...(kit.grade.length ? ['color look'] : []),
  ];
  setStatusHint(`Kept "${name}" with your ${listed(parts)}. It's in this menu in every project`);
}

// The grades that came from a click, so another click may replace them.
function clickedGrades(kits) {
  const looks = lookGroups(offeredLuts()).flatMap(([, list]) => list);
  return new Set([
    gradeKey([]),
    ...kits.map((k) => gradeKey(k.grade)),
    ...looks.map((look) => gradeKey(look.effects([]))),
  ]);
}

const captionSizes = () => Object.fromEntries(Object.keys(CAPTION_LENGTHS).map((key) => [key, captionSize(key)]));
const captionParamsOf = (kit) => kitCaptionParams(kit, unitFrame(project), captionSizes(), captionHow.length);

// Puts a kit on the edit on stage, as one undo step. Text, shapes and captions made from now
// on start with it too.
function applyKit(kit) {
  const grade = kit.grade.filter((e) => e.type !== 'lut' || lutShelf.has(e.params.look));
  const ready = { ...kit, grade };
  const kits = [...kitShelf.read(), ...(project.kit ? [project.kit] : [])];
  commit();
  const done = dressClips(tl.clips.filter(unlocked), ready, {
    captionParams: kit.captions && captionParamsOf(kit),
    shapes: [{}, ...kits.flatMap((k) => (k.shape ? [k.shape.params] : []))],
    grades: clickedGrades(kits),
  });
  project.kit = ready;
  lookChanged();
  setStatusHint(kitSays(kit, done, grade.length < kit.grade.length));
}

function kitSays({ name }, done, lostLook) {
  const on = [
    ...howMany(done.texts, 'text'),
    ...howMany(done.captions, 'caption'),
    ...howMany(done.shapes, 'shape'),
    ...howMany(done.clips, 'clip'),
  ];
  const says = [on.length ? `"${name}" is on ${listed(on)}` : `New text and captions will look like "${name}"`];
  if (done.byHand) says.push(`${listed(howMany(done.byHand, 'clip'))} you graded by hand kept their colors`);
  if (lostLook) says.push('Its look file is no longer on this computer');
  return says.join('. ');
}
