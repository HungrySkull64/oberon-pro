'use strict';
// Log footage: some cameras record a flat, grey picture that holds far more light than
// a screen shows. These are the formulas their makers publish for it, turned back into
// light (1 is white paper, 0.18 mid grey) and then into the colors of a screen. No page
// elements here (test/camera-log.test.js); the effect is in fx/effects/secondary.js.

const pow10 = (x) => Math.pow(10, x);

// From a maker's camera colors to a screen's (BT.709): what red, green and blue are made of.
const GAMUTS = {
  sony: [1.62695, -0.54014, -0.08681, -0.17852, 1.41794, -0.23943, -0.04444, -0.19592, 1.24036],
  sonyWide: [1.87792, -0.79417, -0.08375, -0.17681, 1.351, -0.17419, -0.0262, -0.14842, 1.17462],
  arri3: [1.61752, -0.53729, -0.08024, -0.07057, 1.33461, -0.26404, -0.0211, -0.22695, 1.24806],
  arri4: [1.89312, -0.78088, -0.11224, -0.2057, 1.34026, -0.13456, -0.01271, -0.15218, 1.16489],
  panasonic: [1.80657, -0.6957, -0.11088, -0.17009, 1.30595, -0.13586, -0.02521, -0.15447, 1.17967],
  canon: [1.92386, -0.79876, -0.1251, -0.20431, 1.4959, -0.29159, -0.02369, -0.42013, 1.44381],
  dji: [1.67484, -0.57997, -0.09493, -0.09813, 1.33405, -0.23588, -0.04101, -0.24302, 1.28375],
  wide: [1.66049, -0.58764, -0.07285, -0.12455, 1.1329, -0.00835, -0.01815, -0.10058, 1.11873], // BT.2020
};

// F-Log and D-Log are written alike, with their own numbers.
const fujiLight =
  ({ a, b, c, d, e, f, cut }) =>
  (x) =>
    x < cut ? (x - f) / e : (pow10((x - d) / c) - b) / a;

function appleLight(x) {
  const [low, dark, k] = [-0.05641088, 0.01, 47.28711236];
  if (x >= k * (dark - low) ** 2) return Math.pow(2, (x - 0.69336945) / 0.08550479) - 0.00964052;
  return Math.sqrt(Math.max(0, x) / k) + low;
}

function canon3Light(x) {
  if (x < 0.097465473) return (-0.9 * (pow10((0.12783901 - x) / 0.36726845) - 1)) / 14.98325;
  if (x <= 0.15277891) return (0.9 * (x - 0.12512219)) / 1.9754798;
  return (0.9 * (pow10((x - 0.12240537) / 0.36726845) - 1)) / 14.98325;
}

function arri4Light(x) {
  const [a, b, c] = [(2 ** 18 - 16) / 117.45, (1023 - 95) / 1023, 95 / 1023];
  const s = (7 * Math.LN2 * Math.pow(2, 7 - (14 * c) / b)) / (a * b);
  if (x < 0) return x * s + (Math.pow(2, 14 * (-c / b) + 6) - 64) / a;
  return (Math.pow(2, (14 * (x - c)) / b + 6) - 64) / a;
}

// `light` gives the light for a recorded value of 0 to 1. `code`: its maker counts that
// value from the very bottom of the file's numbers, not from the file's black.
const CAMERA_LOGS = [
  {
    id: 'slog3',
    name: 'Sony S-Log3 (S-Gamut3.Cine)',
    code: true,
    gamut: 'sony',
    light: (x) =>
      x * 1023 >= 171.2102946929
        ? pow10((x * 1023 - 420) / 261.5) * 0.19 - 0.01
        : ((x * 1023 - 95) * 0.01125) / (171.2102946929 - 95),
  },
  { id: 'slog3wide', name: 'Sony S-Log3 (S-Gamut3)', code: true, gamut: 'sonyWide', light: null },
  {
    id: 'clog3',
    name: 'Canon Log 3 (Cinema Gamut)',
    code: true,
    gamut: 'canon',
    light: canon3Light,
  },
  {
    id: 'clog2',
    name: 'Canon Log 2 (Cinema Gamut)',
    code: true,
    gamut: 'canon',
    light: (x) => ((x < 0.092864125 ? -0.9 : 0.9) * (pow10(Math.abs(x - 0.092864125) / 0.24136077) - 1)) / 87.09937546,
  },
  {
    id: 'vlog',
    name: 'Panasonic V-Log',
    code: true,
    gamut: 'panasonic',
    light: (x) => (x < 0.181 ? (x - 0.125) / 5.6 : pow10((x - 0.598206) / 0.241514) - 0.00873),
  },
  {
    id: 'flog',
    name: 'Fujifilm F-Log',
    code: true,
    gamut: 'wide',
    light: fujiLight({
      a: 0.555556,
      b: 0.009468,
      c: 0.344676,
      d: 0.790453,
      e: 8.735631,
      f: 0.092864,
      cut: 0.100537775,
    }),
  },
  {
    id: 'flog2',
    name: 'Fujifilm F-Log2',
    code: true,
    gamut: 'wide',
    light: fujiLight({
      a: 5.555556,
      b: 0.064829,
      c: 0.245281,
      d: 0.384316,
      e: 8.799461,
      f: 0.092864,
      cut: 0.100686686,
    }),
  },
  {
    id: 'nlog',
    name: 'Nikon N-Log',
    code: true,
    gamut: 'wide',
    light: (x) => (x < 452 / 1023 ? Math.pow((x * 1023) / 650, 3) - 0.0075 : Math.exp((x * 1023 - 619) / 150)),
  },
  {
    id: 'dlog',
    name: 'DJI D-Log',
    code: true,
    gamut: 'dji',
    light: (x) => (x <= 0.14 ? (x - 0.0929) / 6.025 : (pow10(3.89616 * x - 2.27752) - 0.0108) / 0.9892),
  },
  { id: 'apple', name: 'Apple Log (iPhone)', gamut: 'wide', light: appleLight },
  {
    id: 'logc3',
    name: 'ARRI LogC3 (EI 800)',
    gamut: 'arri3',
    light: (x) => (x > 0.149658 ? (pow10((x - 0.385537) / 0.24719) - 0.052272) / 5.555556 : (x - 0.092809) / 5.367655),
  },
  { id: 'logc4', name: 'ARRI LogC4', gamut: 'arri4', light: arri4Light },
];
const CAMERA_BY_ID = new Map(CAMERA_LOGS.map((l) => [l.id, l]));
CAMERA_BY_ID.get('slog3wide').light = CAMERA_BY_ID.get('slog3').light;

// A file's black is usually kept at 64 of 1023 and its white at 940; decoding spreads
// those over 0 to 1. This is the recorded number again.
const fileValue = (x) => (64 + 876 * x) / 1023;

const LOG_STEPS = 1024;

// The light for each decoded value, and the camera's colors as a screen's, for the shader.
function cameraTable({ camera, levels }) {
  const { id, code, light, gamut } = CAMERA_BY_ID.get(camera) || CAMERA_LOGS[0];
  const shift = code && levels !== 'full';
  const g = GAMUTS[gamut];
  return {
    id: `log|${id}|${shift}`,
    size: [LOG_STEPS, 1, 1],
    values: { uRed: g.slice(0, 3), uGreen: g.slice(3, 6), uBlue: g.slice(6) },
    data: () => {
      const data = new Float32Array(LOG_STEPS * 4).fill(1);
      for (let i = 0; i < LOG_STEPS; i++) {
        const x = i / (LOG_STEPS - 1);
        data.fill(light(shift ? fileValue(x) : x), i * 4, i * 4 + 3);
      }
      return data;
    },
  };
}
