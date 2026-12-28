'use strict';
// Runs shaders on the graphics card. A picture goes in as a canvas, through
// any number of passes, and comes out on one shared canvas that must be drawn
// somewhere before the next call. The passes work with 16-bit floats, and so do the
// canvases before and after for deep pictures (core/helpers.js).

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

function createFxGpu() {
  const surface = document.createElement('canvas');
  const gl = surface.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;
  const deep = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  coverAll(gl);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const program = shaderStore(gl);
  const targets = targetStore(gl, deep);
  const handOver = extrasStore(gl);
  const sizeSurface = surfaceSizer(gl, targets, !!deep);

  // Draws one pass into `to`, or onto the surface if there is none. The shader sees
  // the picture so far (T), the one before this effect (O) and the saved one (S).
  function drawPass(step, pass, pics, to, about) {
    const body = to || !surface.deep ? pass.body : keptInRange(pass.body);
    const prog = program((pass === AREA_PASS ? GLSL_HEAD : step.head) + body);
    gl.useProgram(prog.p);
    bindTexture(gl, prog, 1, 'O', pics.before.tex, false);
    bindTexture(gl, prog, 2, 'S', (pics.saved || pics.before).tex, false);
    bindTexture(gl, prog, 0, 'T', pics.now.tex, pass.mip);
    handOver(prog, step, pass, about.uRes);
    setValues(gl, prog, { flip: to ? 1 : -1, ...about, ...step.values });
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fbo : null);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function load(source) {
    gl.viewport(0, 0, source.width, source.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targets.input.tex);
    if (source.numbers) loadNumbers(gl, source);
    else if (source.deep) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    for (const x of targets.all) x.used = false;
    return targets.input;
  }

  // steps: [{ passes, head, values, table, mask }]. px: picture pixels per project pixel.
  // `source` can also be { width, height, numbers }, four of 0 to 1 for each pixel, for
  // more exact colors than a picture holds. Then numbers come back too. `toDeep`: a deep
  // picture comes out, for a file with room for it; the screen has no use for one.
  function run(source, steps, px, time, toDeep = false) {
    const about = { uRes: [source.width, source.height], uPx: px, uTime: time };
    sizeSurface(source, toDeep);
    let now = load(source);
    steps.forEach((step, si) => {
      const before = now;
      let saved = null;
      step.passes.forEach((pass, pi) => {
        const last = !source.numbers && si === steps.length - 1 && pi === step.passes.length - 1;
        const to = last ? null : targets.target(source.width, source.height);
        drawPass(step, pass, { now, before, saved }, to, about);
        if (now !== before && now !== saved) now.used = false;
        if (pass.save) saved = to;
        if (to) now = to;
      });
      // The next step only needs what this one ended with.
      for (const x of targets.all) x.used = x === now;
    });
    return source.numbers ? readNumbers(gl, source) : surface;
  }

  return { run, lost: () => gl.isContextLost() };
}

// The shared one, made when first needed and again if the driver resets.
let fxGpu;
function getFxGpu() {
  if (fxGpu === undefined || (fxGpu && fxGpu.lost())) fxGpu = createFxGpu();
  return fxGpu;
}

// Controls as a shader's variables, and their values (`now` has them by key).
const controlLines = (params) =>
  params
    .filter(isPlainParam)
    .map((p) => `uniform ${p.type === 'color' ? 'vec3' : 'float'} u_${p.key};\n`)
    .join('');
function controlValues(params, now) {
  const values = {};
  for (const p of params.filter(isPlainParam)) {
    const v = now[p.key] ?? p.v;
    let value = v;
    if (p.type === 'color') value = hexToRgb(v);
    if (p.type === 'choice') value = p.options.findIndex((o) => o[0] === v);
    values[`u_${p.key}`] = value;
  }
  return values;
}

const effectHeads = new Map();
// The shader opening for an effect type, with one variable per control.
function effectHead(def) {
  if (!effectHeads.has(def.type)) {
    const own = controlLines(def.params.filter((p) => !p.extra));
    effectHeads.set(def.type, GLSL_HEAD + (def.table ? TABLE_HEAD : '') + own);
  }
  return effectHeads.get(def.type);
}

// The shader steps for effect e as it is at media time t. `more`: values besides its controls.
// `shown`: the time of the picture itself (shownTime), for what follows something in it.
function effectStep(e, t, more, shown = t) {
  const def = EFFECT_BY_TYPE.get(e.type);
  const now = paramsAt(e, t);
  const values = controlValues(def.params, now);
  const partial = values.u_mix < 100 || values.u_area > 0;
  const table = def.table && def.table(now, shown);
  const mask = now.area === 'drawn' && now.areaPath ? areaMask(now.areaPath, now.areaSoft) : null;
  Object.assign(values, table?.values, def.values?.(now, shown), { uMask: +!!mask }, more);
  return { passes: partial ? [...def.passes, AREA_PASS] : def.passes, head: effectHead(def), values, table, mask };
}

const DIR_VECTORS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
function transitionStep(tr) {
  const { pass, params } = TRANSITION_BY_TYPE.get(tr.type);
  return {
    passes: [pass],
    head: GLSL_HEAD + TRANSITION_HEAD + controlLines(params),
    values: {
      ...controlValues(params, settingsOf({ params }, tr.set)),
      p: Math.max(0, Math.min(1, tr.p)),
      uIn: tr.arriving ? 1 : 0,
      uAlone: tr.alone ? 1 : 0,
      uDir: DIR_VECTORS[tr.dir] || DIR_VECTORS.left,
    },
  };
}

// Puts a picture through shader steps. If the graphics card can't, the picture
// comes back unchanged and the status bar says so.
let fxFailed = false;
function runFxSteps(source, steps, px, time, toDeep) {
  if (!steps.length) return source;
  try {
    const gpu = getFxGpu();
    if (gpu) return gpu.run(source, steps, px, time, toDeep);
    if (!fxFailed) setStatus('Effects need a graphics card with WebGL 2');
  } catch (e) {
    if (!fxFailed) setStatus(`An effect could not be drawn: ${e.message}`);
  }
  fxFailed = true;
  return source;
}
