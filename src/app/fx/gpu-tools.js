'use strict';
// What gpu.js is built from: compiled shaders, and the textures passes draw into.
// Both keep what they make, so nothing is built twice.

const FX_VERTEX = `#version 300 es
in vec2 at;
out vec2 uv;
uniform float flip;
void main() { uv = at; gl_Position = vec4(at.x * 2.0 - 1.0, (at.y * 2.0 - 1.0) * flip, 0.0, 1.0); }`;

// The one shape ever drawn: a rectangle over the whole picture.
function coverAll(gl) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
}

// Compiles shaders. Returns program(shader text) -> { p, where(variable name) }.
function shaderStore(gl) {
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
    e = {
      p,
      where: (n) => {
        if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n));
        return at.get(n);
      },
    };
    programs.set(src, e);
    return e;
  }
  return program;
}

function newTexture(gl) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  return t;
}

// Textures to draw into, reused between calls while the size stays the same.
// `deep`: 16-bit float where possible, so stacked color changes don't band.
function targetStore(gl, deep) {
  const store = { all: [], input: null, target, resize };
  let size = '';
  function target(w, h) {
    const free = store.all.find((x) => !x.used);
    if (free) {
      free.used = true;
      return free;
    }
    const tex = newTexture(gl);
    if (deep) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const x = { tex, fbo, used: true };
    store.all.push(x);
    return x;
  }
  // Returns whether the size changed.
  function resize(w, h) {
    if (size === `${w}x${h}`) return false;
    size = `${w}x${h}`;
    for (const x of store.all) {
      gl.deleteTexture(x.tex);
      gl.deleteFramebuffer(x.fbo);
    }
    store.all = [];
    if (store.input) gl.deleteTexture(store.input.tex);
    store.input = { tex: newTexture(gl) };
    return true;
  }
  return store;
}

// Makes everything the size of a picture, and the canvas drawn on deep (16-bit float) or
// not, as asked. `deep` on the canvas says what it is.
const surfaceSizer =
  (gl, targets, canBeDeep) =>
  ({ width, height }, wantsDeep) => {
    const surface = gl.canvas;
    const deep = canBeDeep && !!wantsDeep;
    const resized = targets.resize(width, height);
    if (resized) Object.assign(surface, { width, height });
    if (deep !== !!surface.deep || (resized && deep))
      gl.drawingBufferStorage(deep ? gl.RGBA16F : gl.RGBA8, width, height);
    surface.deep = deep;
  };

const TABLE_UNIT = 3; // after the pictures T, O and S
const TABLES_KEPT = 12;

// Tables for shaders, as { id, size: [w, h, d], data() }, kept while they are in use.
// Red, green, blue and alpha as numbers; with `bytes`, only red, as 0 to 255.
// Returns use(prog, table), which hands a table to a shader (TABLE_HEAD in glsl.js).
function tableStore(gl) {
  const kept = new Map(); // id -> texture, the latest used last
  return (prog, { id, size, data, bytes }) => {
    gl.activeTexture(gl.TEXTURE0 + TABLE_UNIT);
    let tex = kept.get(id);
    if (tex) {
      kept.delete(id);
      gl.bindTexture(gl.TEXTURE_3D, tex);
    } else {
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, tex);
      for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
        gl.texParameteri(gl.TEXTURE_3D, way, gl.CLAMP_TO_EDGE);
      for (const at of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, at, gl.LINEAR);
      // Tables aren't pictures: their colors must not be changed on the way in.
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const [inside, order, kind] = bytes ? [gl.R8, gl.RED, gl.UNSIGNED_BYTE] : [gl.RGBA16F, gl.RGBA, gl.FLOAT];
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(gl.TEXTURE_3D, 0, inside, ...size, 0, order, kind, data());
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    }
    kept.set(id, tex);
    if (kept.size > TABLES_KEPT) {
      const [oldest] = kept.keys();
      gl.deleteTexture(kept.get(oldest));
      kept.delete(oldest);
    }
    gl.uniform1i(prog.where('L'), TABLE_UNIT);
    gl.uniform3fv(prog.where('uTable'), size);
  };
}

const MASK_UNIT = 4; // after those and a table
const MASKS_KEPT = 4;

// Drawn areas for shaders, as { id, draw(canvas) } (areas/mask.js), kept while they are in
// use. Returns use(prog, mask, [w, h]), which hands one to a shader at that size.
function maskStore(gl) {
  const kept = new Map(); // id and size -> texture, the latest used last
  const cv = document.createElement('canvas');
  return (prog, { id, draw }, [width, height]) => {
    const key = `${width}x${height} ${id}`;
    let tex = kept.get(key);
    if (tex) kept.delete(key);
    else {
      if (cv.width !== width || cv.height !== height) Object.assign(cv, { width, height });
      draw(cv);
      gl.activeTexture(gl.TEXTURE0 + MASK_UNIT);
      tex = newTexture(gl);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, cv);
    }
    kept.set(key, tex);
    if (kept.size > MASKS_KEPT) {
      const [oldest] = kept.keys();
      gl.deleteTexture(kept.get(oldest));
      kept.delete(oldest);
    }
    bindTexture(gl, prog, MASK_UNIT, 'M', tex, false);
  };
}

// Hands a shader what its step has besides pictures: a table for the effect's own passes,
// a mask for the one that keeps it to an area.
function extrasStore(gl) {
  const useTable = tableStore(gl);
  const useMask = maskStore(gl);
  return (prog, { table, mask }, pass, size) => {
    if (pass !== AREA_PASS && table) useTable(prog, table);
    if (pass === AREA_PASS && mask) useMask(prog, mask, size);
  };
}

// For colors more exact than a picture holds: numbers put in the texture in use, and read
// back from the one drawn last.
function loadNumbers(gl, { width, height, numbers }) {
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, numbers);
}
function readNumbers(gl, { width, height }) {
  const out = new Float32Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, out);
  if (gl.getError()) throw new Error('this graphics card can only draw pictures');
  return out;
}

function bindTexture(gl, prog, unit, name, tex, mip) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.uniform1i(prog.where(name), unit);
}

// values: { name: number | [x, y] | [r, g, b] }
function setValues(gl, prog, values) {
  for (const [name, v] of Object.entries(values)) {
    const at = prog.where(name);
    if (!at) continue;
    if (!Array.isArray(v)) gl.uniform1f(at, v);
    else if (v.length === 2) gl.uniform2fv(at, v);
    else gl.uniform3fv(at, v);
  }
}
