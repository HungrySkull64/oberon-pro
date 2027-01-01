'use strict';
// A style kit as data: how text, captions, shapes and colors look, kept under a name to
// use in any project. It holds the effects themselves (text, shape and the steps of a
// grade), without what belongs to one clip, so whatever new control they get is in a kit
// too. No page elements here (test/style-kit.test.js).
//
//   { name, frame, text, captions, shape, grade, colors, length, captionsOff }
//   frame        the size its places were set in, as unitFrame() gives it
//   text, captions, shape   the effect that says how they look, or null
//   grade        steps of a grade (color/grade.js), without ids
//   colors       those used in the edit, to pick from in Adjust
//   length       how long its captions were (CAPTION_LENGTHS)
//   captionsOff  in a project: another look was picked for its captions
//
// A project keeps a copy of the kit it uses in `project.kit`, so it stays as it is when the
// kit is changed or forgotten, and goes along to another computer.

const KIT_COLORS = 8; // the most a kit holds
const KIT_NAME_MOST = 40; // letters
// What a title and a caption have besides their look.
const TITLE_SETS = ['size'];
const CAPTION_SETS = ['size', 'x', 'y', 'wide', 'turn'];

// ---------- Taking the style out of an edit ----------

// An effect's look at media time t, with these of the controls a look leaves alone.
function styleOf(e, t, sets = []) {
  const ofLook = ([key]) => sets.includes(key) || !effectParam(e.type, key)?.keep;
  return { type: e.type, on: true, params: Object.fromEntries(Object.entries(paramsAt(e, t)).filter(ofLook)) };
}
const clipStyle = (c, sets) => styleOf(madeEffect(c), firstOf(c), sets);

// The one there is most of; the first of those, if there are as many of several.
function mostUsed(list) {
  const counts = new Map();
  for (const x of list) {
    const key = JSON.stringify(x);
    counts.set(key, { x, n: (counts.get(key)?.n || 0) + 1 });
  }
  return [...counts.values()].reduce((a, b) => (b.n > a.n ? b : a), { x: null, n: 0 }).x;
}

// How a camera's log is read goes by the camera, and a drawn area by the shot: a kit has neither.
const forKit = (e) => e.on && e.type !== 'cameralog' && e.params.area !== 'drawn';
const kitGradeOf = (c) => copiedSteps(gradeOf(c.effects).filter(forKit), firstOf(c)).map(({ id, ...e }) => e);

// The colors that can be seen in a text or shape.
function colorsOf({ type, params }) {
  const unseen = { lineTone: !params.line, backTone: !params.back };
  return EFFECT_BY_TYPE.get(type)
    .params.filter((p) => p.type === 'color' && !unseen[p.key] && (!p.shown || p.shown({ use: 'show', ...params })))
    .map((p) => params[p.key]);
}

function colorsIn(styles) {
  const counts = new Map();
  for (const color of styles.flatMap(colorsOf)) counts.set(color, (counts.get(color) || 0) + 1);
  return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a)).slice(0, KIT_COLORS);
}

const isTitle = (c) => isMade(c) && !isCaption(c) && madeEffect(c).type === 'text';
const isShown = (c) => madeEffect(c).params.use === 'show';
const isShape = (c) => isMade(c) && madeEffect(c).type === 'shape' && isShown(c);
const isFilmed = (c) => !isMade(c) && !isSequence(c.m) && takesEffects(c, 'video');

// The style of these clips as a kit. Of each kind the picked one counts, or else what most of
// them look like. Null if there is no style to keep.
function kitFrom(name, clips, picked, { frame, length }) {
  const first = (is, style) => {
    const from = picked.filter(is);
    return mostUsed((from.length ? from : clips.filter(is)).map(style));
  };
  const captions = picked.find(isCaption) || styledCaption(clips.filter(isCaption));
  const graded = (c) => isFilmed(c) && kitGradeOf(c).length > 0;
  const kit = {
    ...{ name, frame, length },
    text: first(isTitle, (c) => clipStyle(c, TITLE_SETS)),
    captions: captions ? clipStyle(captions, CAPTION_SETS) : null,
    shape: first(isShape, (c) => clipStyle(c)),
    grade: first(graded, kitGradeOf) || [],
    colors: colorsIn(clips.filter((c) => isMade(c) && isShown(c)).map((c) => clipStyle(c))),
  };
  return kit.text || kit.captions || kit.shape || kit.grade.length ? kit : null;
}

// ---------- Putting it on ----------

// Effect e in a style. Controls with keyframes keep them.
function inStyle(e, params) {
  const free = Object.entries(params).filter(([key]) => !isKeyed(e, key));
  return { ...e, params: { ...e.params, ...Object.fromEntries(free) } };
}
const withStyle = (c, params) => c.effects.map((e) => (isLayerKind(e) ? inStyle(e, params) : e));

// A kit's captions in a frame of another size. `sizes`: what captions of each length start
// at, as long ones need smaller letters.
function kitCaptionParams(kit, frame, sizes, length) {
  const { x = 0, y = 0, wide, size, ...rest } = kit.captions.params;
  const across = frame.w / kit.frame.w;
  return {
    ...rest,
    x: Math.round(x * across),
    y: Math.round((y * frame.h) / kit.frame.h),
    ...(wide && { wide: Math.round(wide * across) }),
    ...(size && { size: Math.round((size * sizes[length]) / sizes[kit.length]) }),
  };
}

// A grade as text, to tell whether two are the same whatever they leave out.
function gradeKey(effects) {
  const values = (e) => EFFECT_BY_TYPE.get(e.type).params.map((p) => e.params[p.key] ?? p.v);
  return JSON.stringify(
    gradeOf(effects)
      .filter((e) => e.type !== 'cameralog')
      .map((e) => [e.type, e.on, e.keys || null, ...values(e)]),
  );
}

// Dresses clips in a kit: every text, the captions that share a style, shapes nobody
// colored, and the filmed clips. A grade that is none of `grades` (by gradeKey) was made by
// hand, and stays. Gives how many of each there were.
function dressClips(clips, kit, { captionParams, shapes, grades }) {
  const done = { texts: 0, captions: 0, shapes: 0, clips: 0, byHand: 0 };
  const look = ({ size, ...params }) => params; // a title stays as large as it is
  for (const c of clips) {
    if (kit.text && isTitle(c)) {
      c.effects = withStyle(c, look(kit.text.params));
      done.texts++;
    } else if (kit.captions && sharesStyle(c)) {
      c.effects = withStyle(c, captionParams);
      done.captions++;
    } else if (kit.shape && isShape(c) && shapes.some((s) => wearsLook(madeEffect(c), { values: s, own: true }))) {
      c.effects = withStyle(c, kit.shape.params);
      done.shapes++;
    } else if (kit.grade.length && isFilmed(c)) {
      if (grades.has(gradeKey(c.effects))) {
        c.effects = withWholeGrade(c.effects, kit.grade);
        done.clips++;
      } else done.byHand++;
    }
  }
  return done;
}

// ---------- Reading ----------

// A kit from a project file or this computer's list, with only what makes sense in it, or null.
function readKit(raw, known) {
  if (!isThing(raw) || typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const effect = (e) => known.fitting({ type: e.type, on: true, params: { ...e.params } });
  const whole = (e) => isThing(e) && isThing(e.params) && known.effect(e.type);
  const layer = (e, type) => (whole(e) && e.type === type ? effect(e) : null);
  const above0 = (n) => isNumber(n) && n > 0;
  const { frame } = raw;
  return {
    name: raw.name.trim().slice(0, KIT_NAME_MOST),
    frame: above0(frame?.w) && above0(frame?.h) ? { w: frame.w, h: frame.h } : { w: 1920, h: 1080 },
    length: ['short', 'line', 'two'].includes(raw.length) ? raw.length : 'short',
    text: layer(raw.text, 'text'),
    captions: layer(raw.captions, 'text'),
    shape: layer(raw.shape, 'shape'),
    grade: (isList(raw.grade) ? raw.grade : []).filter((e) => whole(e) && isGradeStep(e)).map(effect),
    colors: (isList(raw.colors) ? raw.colors : []).filter(isColor).slice(0, KIT_COLORS),
    ...(raw.captionsOff === true && { captionsOff: true }),
  };
}
