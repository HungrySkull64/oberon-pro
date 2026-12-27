'use strict';
// Ready-made settings for the picture effects: { effect: { name: values } }. What a
// look doesn't mention keeps its starting value. How they are used: looks.js.

const PICTURE_LOOKS = {
  transform: {
    'Corner picture': { x: 640, y: 340, scale: 30 },
    'Zoomed in': { scale: 140 },
    'Upside down': { rotation: 180 },
  },
  steady: {
    'A little': { strength: 30, most: 8 },
    Gliding: { strength: 90, most: 25 },
    'On a tripod': { how: 'still', most: 25 },
  },
  crop: {
    'Cinema bars': { top: 12, bottom: 12 },
    'Rounded card': { left: 6, right: 6, top: 6, bottom: 6, round: 20 },
    'Left half': { right: 50 },
    'Soft edges': { left: 5, right: 5, top: 5, bottom: 5, soft: 140 },
  },
  tilt: {
    'Leaning screen': { swing: 32, size: 88 },
    'Lying down': { lean: 58, size: 110 },
    Dramatic: { swing: 45, lean: 18, depth: 90 },
  },
  shadow: {
    Floating: { distance: 40, angle: 90, soft: 80, dark: 55 },
    Sticker: { distance: 6, soft: 8, line: 14 },
    'Neon edge': { distance: 0, soft: 60, dark: 100, tone: '#3ee6c8', line: 3, lineTone: '#d8fff6' },
  },
  light: {
    Punchy: { contrast: 35, blacks: -15, whites: 15 },
    Faded: { contrast: -25, blacks: 35 },
    'Lift the shadows': { shadows: 60 },
    'Save a bright sky': { highlights: -60, exposure: 0.2 },
    'Day into night': { exposure: -1.8, contrast: 20, highlights: -40 },
  },
  color: {
    'Golden hour': { warmth: 45, tint: 8, vibrance: 25 },
    'Cold morning': { warmth: -40, saturation: -10 },
    Vivid: { vibrance: 60, saturation: 15 },
    'Washed out': { saturation: -45 },
  },
  threetone: {
    'Teal and orange': { shadows: '#1f7f8a', highlights: '#f0a060' },
    Moonlight: { shadows: '#304a90', mids: '#6f80a8', highlights: '#b0c8e8' },
    'Warm film': { shadows: '#5a4a70', mids: '#8a7c70', highlights: '#e8c890', amount: 45 },
  },
  wheels: {
    'Teal and orange': { shX: 38, shY: -30, hlX: -34, hlY: 26, contrast: 18, saturation: 8 },
    'Warm evening': { mdX: -30, mdY: 18, hlX: -40, hlY: 16, alL: 4 },
    'Moonlit night': { alL: -28, shX: 45, shY: -14, mdX: 30, mdY: -10, saturation: -30, contrast: 15 },
    'Bleached film': { saturation: -45, contrast: 55, hlL: 10 },
    'Faded print': { shL: 45, contrast: -12, shX: 20, shY: 12, saturation: -12 },
    'Green city': { shX: -14, shY: -34, mdX: -12, mdY: -14, contrast: 22, saturation: -10 },
  },
  curves: {
    'Gentle contrast': { all: '0 0, 25 19, 75 82, 100 100' },
    'Strong contrast': { all: '0 0, 25 10, 75 91, 100 100' },
    'Matte film': { all: '0 11, 25 24, 75 80, 100 93' },
    'Lift the dark parts': { all: '0 0, 20 34, 60 68, 100 100' },
    'Cross processed': { red: '0 0, 25 15, 75 88, 100 100', green: '0 0, 30 26, 75 82, 100 100', blue: '0 18, 100 84' },
    Negative: { all: '0 100, 100 0' },
  },
  huecurves: {
    'Bluer sky': { sat: '45 50, 58 80, 70 50', light: '45 50, 58 36, 70 50' },
    'Richer greens': { sat: '17 50, 30 74, 45 50', hue: '17 50, 30 58, 45 50' },
    'Autumn leaves': { hue: '14 50, 28 12, 45 50' },
    'Calm skin': { sat: '0 50, 6 38, 15 50' },
    'Only warm colors': { sat: '0 50, 14 50, 22 0, 88 0, 95 50' },
  },
  mono: { 'Dark sky': { reds: 40, blues: -60 }, 'Soft skin': { reds: 55, greens: 10 }, 'Half color': { amount: 50 } },
  levels: { 'Fix a grey picture': { black: 10, white: 88 }, Matte: { low: 12, high: 92 }, Brighter: { mid: 1.5 } },
  posterize: { Poster: { steps: 4 }, 'Comic print': { steps: 5, dots: 60 }, 'Two shades': { steps: 2 } },
  threshold: {
    Ink: { dark: '#000000', bright: '#ffffff' },
    'Violet night': { dark: '#0b0b12', bright: '#8b7cff' },
    Alarm: { dark: '#200000', bright: '#ff3030' },
  },
  rainbow: {
    'Slow drift': { speed: 0.08, amount: 50 },
    Party: { speed: 1.5, amount: 90 },
    'Oil slick': { speed: 0.1, spread: 120, bright: 90, amount: 60 },
  },
  gradmap: {
    'Heat camera': { dark: '#14004a', mid: '#e8343a', bright: '#fff27a' },
    'Old photo': { dark: '#22140c', mid: '#a0764e', bright: '#f8ead0' },
    'Deep sea': { dark: '#020a1c', mid: '#12727e', bright: '#c8fff0' },
    Vapor: { dark: '#2a0a5a', mid: '#ff5fae', bright: '#8ff5ff' },
  },
  gradwash: {
    Sunrise: { from: '#ff5a5a', to: '#ffd27a' },
    Dusk: { from: '#1c2a80', to: '#ff7a9a', angle: 90, mode: 'overlay' },
  },
  split: { 'A hint': { amount: 5 }, '3D glasses': { amount: 26 }, 'Falling apart': { amount: 90, angle: 35 } },
  prism: { 'Old lens': { amount: 18, center: 40 }, 'Through crystal': { amount: 90, center: 0 } },
  blur: { Soft: { radius: 6 }, 'Behind titles': { radius: 45 }, Unrecognizable: { radius: 140 } },
  motionblur: { Speeding: { length: 160 }, Falling: { length: 140, angle: 90 } },
  glow: {
    'Dreamy haze': { amount: 80, radius: 110, from: 20 },
    'Only the lights': { amount: 110, radius: 45, from: 78 },
    'Teal glow': { amount: 100, radius: 70, tone: '#3ee6c8' },
  },
  sharpen: { Crisp: { amount: 70, radius: 1.2 }, 'Grit and detail': { amount: 160, radius: 9 } },
  zoomblur: {
    'Impact!': { amount: 55 },
    'Whirling round': { amount: 0, spin: 28 },
    'Tunnel vision': { amount: 40, clear: 45 },
  },
  lensblur: { 'City lights': { radius: 60, glow: 160 }, 'Six-sided lights': { radius: 55, sides: 6, glow: 150 } },
  miniature: {
    'Model village': { radius: 48, width: 14, punch: 55 },
    'Soft top and bottom': { radius: 26, width: 45, at: 50, punch: 0 },
  },
  ripple: {
    'Under water': { height: 9, length: 340, speed: 0.4 },
    Flag: { height: 42, length: 700, speed: 1 },
    Jelly: { height: 26, length: 120, speed: 2 },
  },
  bulge: { 'Big nose': { amount: 85, radius: 45 }, Pinched: { amount: -70 }, Bubble: { amount: 60, radius: 110 } },
  twirl: {
    'Down the drain': { angle: 540, radius: 90 },
    'A slight turn': { angle: 40 },
    'Tight knot': { angle: 720, radius: 35 },
  },
  mirror: { 'Left meets right': { sides: 1 }, Kaleidoscope: { sides: 6 }, Snowflake: { sides: 12, angle: 15 } },
  shake: {
    Handheld: { amount: 7, speed: 2, turn: 0.4 },
    Earthquake: { amount: 60, speed: 13, turn: 3, zoom: 12 },
    'Bass hit': { amount: 26, speed: 18, turn: 0 },
  },
  lens: {
    'Action camera': { amount: 50, fringe: 15 },
    'Door peephole': { amount: 100, zoom: 70, edges: 'clear' },
    'Old TV bulge': { amount: 22 },
  },
  haze: {
    'Desert road': { amount: 9, size: 70 },
    'Behind a jet': { amount: 45, size: 60, rise: 300 },
    'Dream wobble': { amount: 60, size: 380, speed: 40 },
  },
  glass: {
    'Shower door': { kind: 'drops', size: 40 },
    'Glass bricks': { kind: 'blocks', size: 130, bend: 110 },
    Frosted: { kind: 'frost', bend: 45 },
    'Wide ribs': { kind: 'ribs', size: 130, bend: 120 },
  },
  tunnel: {
    'Hyper drive': { fly: 90, spin: 40, repeat: 4 },
    'Tiny planet': { kind: 'planet', size: 60 },
    Plughole: { fly: -40, spin: 220 },
  },
  pixelate: {
    'Hide a face': { shape: 'squares', size: 46 },
    Honeycomb: { shape: 'hexagons', size: 40, gap: 10, bevel: 30 },
    'Bathroom tiles': { size: 44, gap: 8, grout: '#d8d8dc', bevel: 55, uneven: 18 },
    'Stained glass': { shape: 'triangles', size: 60, gap: 9, uneven: 45, bevel: 20 },
    'Eight bit': { size: 14, shades: 5 },
    'Building up': { size: 50, cover: 50, behind: 'clear' },
  },
  tile: {
    'Wall of screens': { across: 5, down: 5, gap: 8 },
    'Endless mirror': { across: 3, down: 3, flip: 'mirror' },
    Bricks: { across: 4, down: 6, shift: 50 },
  },
  slices: {
    Blinds: { count: 14, amount: 12, order: 'zigzag' },
    Shredder: { count: 70, amount: 30, angle: 90 },
    'Bad signal': { count: 24, amount: 14, speed: 6 },
    Stairs: { count: 9, amount: 30, order: 'stairs' },
  },
  grain: {
    'Fine film': { amount: 14, size: 1.5 },
    'Super 8': { amount: 45, size: 3, hue: 25 },
    'No signal': { amount: 100, size: 3 },
  },
  vignette: {
    Subtle: { amount: 25, size: 65 },
    Spotlight: { amount: 95, size: 35, soft: 45 },
    'White dream': { amount: -70 },
  },
  tape: {
    'Nineties home video': { amount: 40, lines: 45, bleed: 70 },
    'Chewed tape': { amount: 100, lines: 70, bleed: 100 },
  },
  flash: {
    Lightning: { kind: 'flicker', rate: 7, amount: 90 },
    'On the beat (120)': { rate: 2, length: 30 },
    'Dying bulb': { kind: 'flicker', rate: 11, amount: 55, tone: '#000000' },
  },
  leak: {
    'Warm film': { amount: 60 },
    'Teal dream': { a: '#3ee6c8', b: '#8b7cff', amount: 75 },
    'Burnt end of the roll': { amount: 160, size: 85 },
  },
  halftone: {
    Newspaper: { ink: 'two', size: 8, contrast: 70 },
    'Pop art': { ink: 'print', size: 22 },
    Banknote: { shape: 'lines', ink: 'two', size: 7, dark: '#1c4a3a', paper: '#e8efe0' },
  },
  ledwall: {
    'Stadium screen': { size: 12 },
    'Up close': { size: 44, shape: 'rgb', gap: 20, bright: 260 },
    'Old tube TV': { size: 7, shape: 'rgb', gap: 25, bright: 240, roll: 40 },
  },
  sketch: {
    'Ink pen': { strength: 190, width: 1.4, shade: 25, pencil: '#000000', paper: '#ffffff' },
    'Chalk on a board': { pencil: '#f0f4ee', paper: '#20302a', jitter: 45 },
    'Colored pencil': { tint: 85, shade: 40 },
  },
  paint: {
    Watercolor: { size: 14, color: 90, canvas: 45 },
    'Thick oil': { size: 28, color: 150, canvas: 35 },
    'Smooth cartoon': { size: 9, color: 190, canvas: 0 },
  },
  driftwave: { Lazy: { amount: 22, size: 80, speed: 18 }, Storm: { amount: 90, size: 40, speed: 140 } },
  undertow: { Pulled: { amount: 60, swirl: 0 }, 'Into the whirl': { amount: 70, swirl: 85, glow: 90 } },
  neon: { 'Hot sign': { a: '#ff3c8e', b: '#ffb03a', amount: 140 }, 'Over the picture': { dim: 15, amount: 80 } },
  glitch: { 'A nervous tick': { amount: 25, rate: 20 }, Meltdown: { amount: 100, rate: 95, speed: 22 } },
  shallows: {
    'Swimming pool': { size: 220, light: 70, deep: 25 },
    'Coral reef': { size: 380, light: 45, deep: 60, water: '#0f6f9a' },
    'Night swim': { deep: 85, light: 90, water: '#0c2a5a' },
  },
  afterglow: {
    Fireflies: { a: '#ffe27a', b: '#ff9a3c', size: 60, speed: 25 },
    Snow: { a: '#ffffff', b: '#c8dcff', size: 34, speed: -120, reach: 100 },
  },
  riptide: {
    'Hair in the wind': { angle: 0, length: 420, strands: 40, curl: 70 },
    'Torn sideways': { angle: 0, length: 700, strands: 4, curl: 0 },
  },
};
