'use strict';
// The Color panel's Grade menu: keeping a grade, using it on other clips, and saving it
// as a look file. And what the panel's other buttons do.

const gradable = () => tl.clips.filter((c) => canGrade(c) && !isMade(c)).sort((a, b) => a.start - b.start);

// Puts a copy of clip c's grade on others, as one undo step.
function useGradeOn(c, others) {
  if (!others.length) return;
  commit();
  const steps = gradeOf(c.effects);
  for (const x of others) x.effects = withGrade(x.effects, copiedSteps(steps, adjustTime(c)));
  lookChanged();
  setStatusHint(`Grade used on ${others.length === 1 ? clipName(others[0]) : `${others.length} clips`}`);
}

function gradeItems(c) {
  const all = gradable();
  const here = all.filter((x) => x.track === c.track);
  const [before, after] = [here[here.indexOf(c) - 1], here[here.indexOf(c) + 1]];
  const others = all.filter((x) => x !== c);
  const from = (list) => list.filter((x) => x !== c);
  const targets = [
    ['The next clip', after ? [after] : []],
    ['The selected clips', from(selectedClips().filter(canGrade))],
    [`Every clip of ${c.m.name}`, others.filter((x) => x.m === c.m)],
    ['Every clip on this track', from(here)],
  ];
  const empty = !gradeOf(c.effects).length;
  return [
    { input: 'Keep this grade as…', action: (name) => keepGrade(c, name) },
    { line: true },
    { heading: 'Use this grade on' },
    ...targets.map(([label, clips]) => ({
      label,
      disabled: empty || !clips.length,
      action: () => useGradeOn(c, clips),
    })),
    { line: true },
    {
      label: 'Take the grade of the clip before',
      disabled: !before || !gradeOf(before.effects).length,
      action: () => useGradeOn(before, [c]),
    },
    { line: true },
    { heading: 'Save as a .cube' },
    ...LOOK_SIZES.map(([n, label, title]) => ({ label, title, disabled: empty, action: () => saveLookFile(c, n) })),
  ];
}

function gradeButton(id, action) {
  $(id).addEventListener('click', () => {
    $(id).blur(); // the keys are for the edit again
    action($(id));
  });
}
gradeButton('gr-add', (b) => addStepMenu(gradedClip(), b));
gradeButton('gr-compare', () => compare.toggle());
gradeButton('gr-hold', () => compare.hold());
gradeButton('gr-reset', () => {
  const c = gradedClip();
  changeEffects(c, withoutGrade(c.effects));
  setStatusHint(`${clipName(c)} has its own colors again`);
});
gradeButton('gr-menu', (b) => {
  const r = b.getBoundingClientRect();
  openMenu(r.left, r.bottom + 2, gradeItems(gradedClip()));
});
