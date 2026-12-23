'use strict';
// Turns a clip's grade into a look file (.cube), to use in a camera, a monitor or another
// program: every mix of red, green and blue goes through the grade's own shaders.

const LOOK_SIZES = [
  [33, 'Look file, 33 steps', 'What most programs, cameras and monitors take'],
  [65, 'Look file, 65 steps', 'Finer, for finishing. Some cameras and monitors can’t read it'],
];

function bakeSteps(steps, n, t) {
  const gpu = getFxGpu();
  if (!gpu) throw new Error('it needs a graphics card with WebGL 2');
  const colors = { width: n * n, height: n, numbers: everyColor(n) };
  if (!steps.length) return colors.numbers;
  return gpu.run(
    colors,
    steps.map((e) => effectStep(e, t)),
    1,
    t,
  );
}

async function saveLookFile(c, n) {
  const { steps, left } = forLookFile(c.effects);
  if (!steps.length) {
    setStatusHint('There is nothing in this grade that a look file can hold');
    return;
  }
  try {
    const name = `${clipName(c).replace(/\.[^.]+$/, '')} grade`;
    const saved = await wc.saveLook(cubeText(name, n, bakeSteps(steps, n, adjustTime(c))), name);
    if (!saved) return;
    const out = left.length ? `. Left out, as a look file can’t hold it: ${left.join(', ')}` : '';
    setStatusHint(`Saved ${saved}${out}`);
  } catch (e) {
    setStatusHint(`Could not save the look: ${errorText(e)}`);
  }
}
