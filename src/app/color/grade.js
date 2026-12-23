'use strict';
// A clip's grade: its color effects, in the order they run. The Color panel shows them
// as steps. They are ordinary effects of the clip, so Adjust shows them too. As with all
// effect data, nothing here changes a list in place. No page elements
// (test/grade.test.js).

const isGradeStep = (e) => EFFECT_BY_TYPE.get(e.type)?.group === 'Color';
const gradeOf = (effects) => effects.filter(isGradeStep);
const withoutGrade = (effects) => effects.filter((e) => !isGradeStep(e));

// What a step is called: the name someone gave it, or its effect's.
const stepName = (e) => e.title || EFFECT_BY_TYPE.get(e.type).name;
const withTitle = (effects, id, title) =>
  effects.map((e) => {
    if (e.id !== id) return e;
    const named = { ...e, title };
    if (!title) delete named.title;
    return named;
  });

// The same steps for another clip, with ids of their own. Keyframes stay behind: they
// belong to moments of the clip they were made on. `at`: the time whose values to take.
const copiedSteps = (steps, at) =>
  steps.map(({ keys, ...e }) => ({
    ...e,
    id: nextEffectId++,
    params: { ...paramsAt({ ...e, ...(keys && { keys }) }, at) },
  }));

// Puts a grade in place of the one there is: where that was, or last.
function withGrade(effects, steps) {
  const first = effects.findIndex(isGradeStep);
  const rest = withoutGrade(effects);
  const at = first < 0 ? rest.length : withoutGrade(effects.slice(0, first)).length;
  return [...rest.slice(0, at), ...steps, ...rest.slice(at)];
}

// Moves a step past the one beside it: by -1 or 1.
function movedStep(effects, id, by) {
  const steps = gradeOf(effects);
  const i = steps.findIndex((e) => e.id === id);
  const other = steps[i + by];
  if (!other) return effects;
  return by < 0 ? reordered(effects, id, other.id) : reordered(effects, other.id, id);
}

// ---------- A grade as a look file ----------

// Can a step be told as "this color becomes that one"? Not if it differs from place to
// place or from moment to moment.
const isPlainStep = (e) =>
  (e.params.area ?? 'all') === 'all' && e.type !== 'rainbow' && !(e.type === 'picked' && e.params.clean > 0);

// The steps of a grade that a look file can hold, and the names of those it can't.
function forLookFile(effects) {
  const steps = gradeOf(effects).filter((e) => e.on);
  return { steps: steps.filter(isPlainStep), left: steps.filter((e) => !isPlainStep(e)).map(stepName) };
}
