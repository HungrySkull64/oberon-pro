'use strict';
// Runs shaders.js on the graphics card. A picture goes in as a canvas, through
// any number of passes, and comes out on one shared canvas that must be drawn
// somewhere before the next call.

const FX_VERTEX = `#version 300 es
in vec2 at;
out vec2 uv;
uniform float flip;
void main() { uv = at; gl_Position = vec4(at.x * 2.0 - 1.0, (at.y * 2.0 - 1.0) * flip, 0.0, 1.0); }`;

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

function createFxGpu() {
  const surface = document.createElement('canvas');
  const gl = surface.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  // Work in 16-bit float where possible, so stacked color changes don't band.
  const deep = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

  function compile(kind, src) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const vertex = compile(gl.VERTEX_SHADER, FX_VERTEX);

  const programs = new Map(); // shader text -> { p, where(name) }
  function program(src) {
    let e = programs.get(src);
    if (e) return e;
    const p = gl.createProgram();
    gl.attachShader(p, vertex);
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, src));
    gl.bindAttribLocation(p, 0, 'at');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const at = new Map();
    e = { p, where: (n) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n); } };
    programs.set(src, e);
    return e;
  }

  // Textures are reused between calls while the size stays the same.
  let size = '';
  let pool = [];
  let input = null;
  function texture() {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return t;
  }
  function target(w, h) {
    const free = pool.find((x) => !x.used);
    if (free) { free.used = true; return free; }
    const tex = texture();
    if (deep) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const x = { tex, fbo, used: true };
    pool.push(x);
    return x;
  }
  function fit(w, h) {
    if (size === `${w}x${h}`) return;
    size = `${w}x${h}`;
    surface.width = w;
    surface.height = h;
    for (const x of pool) { gl.deleteTexture(x.tex); gl.deleteFramebuffer(x.fbo); }
    pool = [];
    if (input) gl.deleteTexture(input.tex);
    input = { tex: texture() };
  }

  function bind(prog, unit, name, tex, mip) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.uniform1i(prog.where(name), unit);
  }

  // steps: [{ passes, head, values: { name: number | [x, y] | [r, g, b] } }]
  function run(source, steps, px, time) {
    const w = source.width;
    const h = source.height;
    fit(w, h);
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, input.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    for (const x of pool) x.used = false;
    let now = input;
    steps.forEach((step, si) => {
      const before = now;
      let saved = null;
      step.passes.forEach((pass, pi) => {
        const last = si === steps.length - 1 && pi === step.passes.length - 1;
        const to = last ? null : target(w, h);
        const prog = program(step.head + pass.body);
        gl.useProgram(prog.p);
        bind(prog, 1, 'O', before.tex, false);
        bind(prog, 2, 'S', (saved || before).tex, false);
        bind(prog, 0, 'T', now.tex, pass.mip);
        gl.uniform1f(prog.where('flip'), last ? -1 : 1);
        gl.uniform2f(prog.where('uRes'), w, h);
        gl.uniform1f(prog.where('uPx'), px);
        gl.uniform1f(prog.where('uTime'), time);
        for (const [k, v] of Object.entries(step.values)) {
          const loc = prog.where(k);
          if (!loc) continue;
          if (!Array.isArray(v)) gl.uniform1f(loc, v);
          else if (v.length === 2) gl.uniform2fv(loc, v);
          else gl.uniform3fv(loc, v);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, last ? null : to.fbo);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (now !== before && now !== saved) now.used = false;
        if (pass.save) saved = to;
        if (to) now = to;
      });
      // The next step only needs what this one ended with.
      for (const x of pool) x.used = x === now;
    });
    return surface;
  }

  return { run, lost: () => gl.isContextLost() };
}

// The shared one, made when first needed and again if the driver resets.
let fxGpu;
function getFxGpu() {
  if (fxGpu === undefined || (fxGpu && fxGpu.lost())) fxGpu = createFxGpu();
  return fxGpu;
}

const effectHeads = new Map();
// The shader opening for an effect type, with one variable per control.
function effectHead(def) {
  if (!effectHeads.has(def.type)) effectHeads.set(def.type, GLSL_HEAD + def.params.map((p) => `uniform ${p.type === 'color' ? 'vec3' : 'float'} u_${p.key};\n`).join(''));
  return effectHeads.get(def.type);
}

function effectStep(e) {
  const def = EFFECT_BY_TYPE.get(e.type);
  const values = {};
  for (const p of def.params) {
    const v = e.params[p.key] ?? p.v;
    values[`u_${p.key}`] = p.type === 'color' ? hexToRgb(v) : p.type === 'choice' ? p.options.findIndex((o) => o[0] === v) : v;
  }
  return { passes: FX_PASSES[e.type], head: effectHead(def), values };
}

const DIR_VECTORS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
function transitionStep(tr) {
  return {
    passes: [TRANSITION_PASSES[tr.type]],
    head: GLSL_HEAD + TRANSITION_HEAD,
    values: { p: Math.max(0, Math.min(1, tr.p)), uIn: tr.arriving ? 1 : 0, uAlone: tr.alone ? 1 : 0, uDir: DIR_VECTORS[tr.dir] || DIR_VECTORS.left },
  };
}

// Puts a picture through shader steps. If the graphics card can't, the picture
// comes back unchanged and the status bar says so.
let fxFailed = false;
function runFxSteps(source, steps, px, time) {
  if (!steps.length) return source;
  try {
    const gpu = getFxGpu();
    if (gpu) return gpu.run(source, steps, px, time);
    if (!fxFailed) setStatus('Effects need a graphics card with WebGL 2');
  } catch (e) {
    if (!fxFailed) setStatus(`An effect could not be drawn: ${e.message}`);
  }
  fxFailed = true;
  return source;
}
