'use strict';
// Ready-made settings for the transitions, as in picture.js. What a look
// doesn't mention keeps its starting value.

const TRANSITION_LOOKS = {
  ...UNCOVERING_LOOKS,
  // Fades and light
  dissolve: {
    'Like film': { linger: 80 },
    Dreamy: { soft: 55, linger: 40 },
    'Slowly forward': { drift: 12 },
  },
  black: {
    'Long pause': { hold: 45 },
    'Closes from the edges': { edges: 100, hold: 15 },
    'Sinks from the middle': { edges: -100, hold: 15 },
  },
  white: {
    'Burns out': { burn: 80 },
    'Blinding light': { edges: -80, burn: 100, hold: 30 },
    'From the edges': { edges: 100 },
  },
  tint: {
    'Red alert': { from: '#ff1f3d', to: '#ff1f3d', hold: 20 },
    Sunset: { from: '#ff5f6d', to: '#ffc371', edges: -60 },
    'Deep blue': { from: '#0b1a3a', to: '#0b1a3a', edges: 80, hold: 20 },
  },
  defocus: {
    Gentle: { size: 28, shine: 40 },
    'City lights': { size: 130, shine: 330 },
    'Wide lens': { size: 110, shine: 250, oval: 65, fringe: 25 },
  },
  flash: {
    Paparazzi: { count: 4, glow: 25 },
    'Slow glow': { glow: 100 },
    'Blue lightning': { count: 3, tone: '#b8d4ff', glow: 15 },
  },
  blowout: {
    'Golden hour': { tone: '#ffc06a', power: 90, size: 90 },
    'Cold light': { tone: '#bfe0ff' },
    'Hard and quick': { power: 220, size: 15, overlap: 15 },
  },
  leak: {
    'Old camera': { tone: '#ff8a3c', tone2: '#ffd06a', streak: 20, size: 140 },
    'Neon night': { tone: '#8b7cff', tone2: '#3ee6c8' },
    'Soft morning': { tone: '#ffd9a0', tone2: '#ffb0a0', power: 75, size: 200, streak: 10 },
  },
  filmburn: {
    'Blue flame': { tone: '#2a4bff', tone2: '#8fe0ff' },
    'Many small spots': { size: 40, sides: 0 },
    Calm: { flicker: 0, size: 180 },
  },
  // Originals
  break: {
    'Lava flow': { foam: '#ffe9a0', crest: '#ffb03a', water: '#f0461e', depths: '#5a0f14', see: 5 },
    'Night tide': { foam: '#cfe0ff', crest: '#3a62b8', water: '#16306e', depths: '#0a1030', see: 10 },
    'Calm and clear': { roll: 30, lace: 35, see: 80 },
    'Big surf': { wide: 200, roll: 200, lace: 180 },
  },
  signal: {
    'Big blocks': { count: 5, beat: 8 },
    'Fine static': { count: 48, beat: 30, tear: 40 },
    'Badly broken': { dirt: 60, tear: 220, split: 250 },
  },
  tape: {
    'Slightly worn': { noise: 25, bend: 35, rolls: 0 },
    'Lost tracking': { noise: 100, bend: 220, rolls: 3 },
    'Rolling only': { noise: 10, bend: 10, rolls: 4, lines: 0 },
  },
  melt: {
    'Thick drips': { count: 9, uneven: 90 },
    'Old game': { count: 80, edge: 'square', stretch: 0, uneven: 80, shadow: 0 },
    Curtain: { uneven: 12, stretch: 100, count: 14 },
  },
  scan: {
    'Red laser': { tone: '#ff2f3d', tone2: '#ff7a5c', grid: 0, wide: 18 },
    Blueprint: { tone: '#ffffff', tone2: '#7fb4ff', grid: 40, dark: 90, wide: 70 },
    'Only the beam': { grid: 0, dark: 0, wide: 5 },
  },
  neon: {
    'One color': { tone: '#8b7cff', tone2: '#8b7cff' },
    'Fine pencil': { tone: '#ffffff', tone2: '#ffffff', line: 1.5, shine: 10 },
    'Hot glow': { tone: '#ff5a14', tone2: '#ffd23c', line: 5, shine: 220 },
  },
  flicker: {
    'Only the cuts': { zoom: 0, flash: 0 },
    'Turned colors': { turned: 60, count: 9 },
    Frantic: { count: 18, zoom: 45, flash: 45 },
  },
  bars: {
    'Level meter': { count: 24, blocks: 28, gap: 22, tone: '#3ee6c8', tone2: '#ff3c8e' },
    'Smooth columns': { count: 9, jump: 45, gap: 0, cap: 0 },
    'Very lively': { count: 48, jump: 200, speed: 220 },
  },
  // Moves
  slide: {
    Bounces: { bounce: 100, shadow: 60 },
    'Over a sinking clip': { shrink: 14, dim: 60, shadow: 60 },
    'Fast and soft': { blur: 80 },
  },
  push: {
    Bounces: { bounce: 100 },
    'With a gap': { gap: 8 },
    'Fast and soft': { blur: 80 },
    Rubber: { bend: 80, bounce: 40 },
  },
  whip: {
    'Several pictures': { swings: 4, blur: 70 },
    'Shaky hands': { wobble: 90, blur: 60 },
    'Colors come apart': { split: 80 },
  },
  zoom: {
    Backward: { way: 'out' },
    Corkscrew: { spin: 90, blur: 40 },
    'Deep dive': { amount: 450, blur: 60, split: 50 },
    'Gentle punch': { amount: 40, blur: 12 },
  },
  doors: {
    'Doors close': { way: 'close', grow: 0 },
    'Up and down': { angle: 90 },
    Jaws: { teeth: 45, count: 5, angle: 90, bounce: 30 },
    'Cut on a slant': { angle: 25 },
  },
  strips: {
    'Two halves': { count: 2, stagger: 0 },
    Ribbons: { count: 18, stagger: 80, way: 'same' },
    'All sizes': { uneven: 100, count: 9 },
  },
  spin: {
    'Quarter turn': { turns: 90, zoom: 60 },
    'Washing machine': { turns: 720, zoom: 80, blur: 100 },
    'Little twist': { turns: 25, zoom: 15, blur: 30 },
  },
  squeeze: {
    'Half squeezed': { amount: 50, bounce: 0 },
    Springy: { bounce: 100 },
  },
  shake: {
    'Small knock': { amount: 35, tilt: 2, zoom: 5, split: 0 },
    Earthquake: { amount: 220, speed: 180, tilt: 16, zoom: 35 },
    'Bass hit': { amount: 60, speed: 200, zoom: 40, split: 80 },
  },
  pop: {
    'Twirls in': { tilt: 180, bounce: 20 },
    'Like a sticker': { bounce: 90, round: 60, shadow: 80 },
    'Steady and dark': { bounce: 0, dim: 70, round: 0 },
  },
  roll: {
    'One slip': { rolls: 1 },
    'Runs wild': { rolls: 9, blur: 90, jitter: 80 },
    'White line': { tone: '#f4f0e6', gap: 10 },
  },
  fall: {
    'Straight down': { swing: 0, tilt: 0, drift: 0 },
    'Spins off': { tilt: 170, drift: 45 },
  },
  cards: {
    'Small and round': { size: 40, round: 40 },
    'Violet table': { tone: '#8b7cff', tilt: 12 },
    'Nearly full': { size: 85, tilt: 0, round: 4 },
  },
  // Depth
  cube: {
    'Far away': { back: 130, near: 80 },
    'Flat and calm': { near: 10, back: 0, shade: 20 },
    Bounces: { bounce: 100 },
  },
  flip: {
    'Four panels': { columns: 4 },
    'Wall of tiles': { columns: 8, rows: 5, stagger: 80 },
    'Flips twice more': { turns: 5, blur: 40 },
  },
  swing: {
    'One door': { leaves: 'one' },
    Saloon: { bounce: 100 },
    'Into the dark': { dim: 100, grow: 45 },
  },
  page: {
    'Straight page': { tilt: 0 },
    Poster: { curl: 34, tone: '#ffffff', see: 0, tilt: 35 },
    'Thin paper': { curl: 7, see: 65 },
  },
  tunnel: {
    'Straight ahead': { tilt: 0 },
    'Very fast': { near: 100, blur: 90 },
    'Tumbles past': { tilt: 120, round: 40 },
  },
  // Bends and blurs
  whirl: {
    'Slow stir': { turns: 120, zoom: 0 },
    'Down the drain': { turns: 1080, zoom: 100, size: 140 },
    'The other way': { turns: -360 },
  },
  ripple: {
    'One big wave': { count: 1, size: 300, height: 250 },
    'Light rain': { count: 10, size: 40, height: 60 },
    'Hardly there': { height: 35, shine: 15, soft: 100 },
  },
  liquid: {
    Oil: { size: 220, amount: 180, split: 60 },
    Boiling: { size: 45, speed: 300, amount: 140 },
    'Soft melt': { amount: 40, overlap: 90, split: 0 },
  },
  kaleido: {
    'Many mirrors': { sides: 14, turns: 180 },
    'Two mirrors': { sides: 2, turns: 45 },
    'Fast spin': { turns: 540, sides: 8 },
  },
  pixels: {
    'Giant squares': { size: 380, steps: 6 },
    'Round lights': { round: 100, gap: 25, size: 90 },
    'Fine and smooth': { size: 40, steps: 24 },
  },
  bubble: {
    'Clear lens': { shine: 0, split: 0, edge: 15 },
    'Soap bubble': { split: 100, shine: 100, bulge: 80 },
  },
  prism: {
    'Three pictures': { smooth: 0, amount: 180 },
    'Rainbow turn': { spin: 180, amount: 160, smooth: 100 },
    'Slight shift': { amount: 40, zoom: 0 },
  },
  jump: {
    'Only streaks': { shine: 0, spin: 0 },
    Wormhole: { spin: 140, amount: 200, tone: '#8b7cff' },
    'Golden rush': { tone: '#ffc84a', shine: 220 },
  },
  shatter: {
    'Big shards': { count: 4, turn: 40 },
    'To dust': { count: 28, turn: 200, crack: 10 },
    'Long cracks first': { crack: 80, shine: 100 },
    'Falls to bits': { fly: 0, turn: 160 },
  },
};
