'use strict';
// What the speed check's numbers mean: which settings suit this computer, and the results
// in words, short for the window and in full to copy. No page elements here
// (test/speed-check.test.js).
//
// Results: { computer: { system, processor, threads, memory, card }, effects: whether they
// could be drawn, play: { lines: timing }, uhd: timing, exact: { hd, uhd } in ms, strip:
// pictures a second, exports: { processor: timing, card: timing and `encoder`, or null },
// cardFailed }. A timing is { fps, reading, drawing, writing }, the last three in ms a frame.

const CHECK_FPS = 30; // of the edit that is played
const CHECK_UHD_FPS = 60;
// Playing needs room to spare, for sound, the rest of the window and heavier edits.
const ROOM_TO_SPARE = 1.5;
const QUICK_STOP = 200; // ms for an exact picture that doesn't feel like waiting

// The settings that play at each sharpness. The lowest still stops on a sharp picture.
const PLAY_SETTINGS = {
  1080: { level: 1080, lighter: false },
  720: { level: 'auto', lighter: false },
  540: { level: 540, lighter: false },
  360: { level: 'auto', lighter: true },
};
const CHECK_LINES = Object.keys(PLAY_SETTINGS)
  .map(Number)
  .sort((a, b) => b - a);

const playsWell = (timing, fps) => timing.fps >= fps * ROOM_TO_SPARE;

// The sharpest picture that plays smoothly, or null.
const smoothLines = (r) => CHECK_LINES.find((lines) => playsWell(r.play[lines], CHECK_FPS)) ?? null;
const easyUhd = (r) => playsWell(r.uhd, CHECK_UHD_FPS) && r.exact.uhd <= QUICK_STOP;

// { lines, copies, encoder }: the picture to play at, whether 4K needs lighter copies, and
// what should make exports. null means it doesn't matter here, so it stays as it is.
function bestSettings(r) {
  const { processor, card } = r.exports;
  const quicker = card && card.fps >= processor.fps ? 'card' : 'processor';
  return {
    lines: smoothLines(r) ?? CHECK_LINES.at(-1),
    copies: easyUhd(r) ? null : true,
    encoder: card || r.cardFailed ? quicker : null,
  };
}

const playName = ({ level, lighter }) =>
  `${level === 'auto' ? 'Automatic' : `${level}p`}${lighter ? ', lighter while playing' : ''}`;
const makerName = (encoder) => (encoder === 'card' ? 'Graphics card' : 'Processor');

// What to change, for settings `now`: { lines, level, lighter, copies, encoder }.
// [{ name, from, to, set }], where `set` holds the new settings.
function settingChanges(best, now) {
  const out = [];
  if (best.lines !== now.lines) {
    const set = PLAY_SETTINGS[best.lines];
    const onOff = ({ lighter }) => (lighter ? 'On' : 'Off');
    out.push(
      set.level === now.level
        ? { name: 'Lighter while playing', from: onOff(now), to: onOff(set), set }
        : { name: 'Preview quality', from: playName(now), to: playName(set), set },
    );
  }
  if (best.copies && !now.copies)
    out.push({ name: 'Lighter copies of heavy videos', from: 'Off', to: 'On', set: { copies: true } });
  if (best.encoder && best.encoder !== now.encoder) {
    const [from, to] = [now.encoder, best.encoder].map(makerName);
    out.push({ name: 'Exports made by', from, to, set: { encoder: best.encoder } });
  }
  return out;
}

// "NVIDIA GeForce RTX 3060", from what the browser calls it.
function cardName(renderer) {
  const inside = /^ANGLE \([^,]*, (.*)\)$/.exec(renderer)?.[1] ?? renderer;
  return inside.replace(/ \(0x[0-9a-f]+\)/i, '').replace(/( Direct3D| OpenGL|, ).*$/, '') || 'unknown';
}

// Drawn by the processor, as there is no graphics card or its driver doesn't work.
const isMadeUpCard = (card) => /swiftshader|llvmpipe|basic render/i.test(card);

// ---------- In words ----------

const EXPORT_MINUTE = 60 * CHECK_FPS; // frames
const inSeconds = (ms) => `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)} s`;

function quickestExport({ exports: { processor, card } }) {
  const best = card && card.fps >= processor.fps ? card : processor;
  return madeText(EXPORT_MINUTE / best.fps, best.encoder || 'processor');
}

// For the window: [what, how it went].
function shortResults(r) {
  const lines = smoothLines(r);
  const { card } = r.computer;
  return [
    ['Playing an edit', lines ? `Smooth at ${lines}p` : 'Not smooth, even at 360p'],
    ['Playing 4K', easyUhd(r) ? 'Smooth' : 'Needs lighter copies'],
    ['Stopping on a frame', `Sharp after ${inSeconds(r.exact.hd)}`],
    ['Exporting a minute', `About ${quickestExport(r)}`],
    ['Effects drawn by', r.effects ? (isMadeUpCard(card) ? 'The processor, no graphics card found' : card) : 'Nothing'],
  ];
}

const timingText = ({ fps, reading, drawing, writing }) =>
  `${fps.toFixed(1)} fps (waiting for video ${reading.toFixed(1)} ms, drawing ${drawing.toFixed(1)} ms` +
  `${writing === undefined ? '' : `, writing ${writing.toFixed(1)} ms`} a frame)`;

// Everything, to copy. No names of files, folders or people.
function fullResults(r, version, now) {
  const { system, processor, threads, memory, card } = r.computer;
  const byCard = r.exports.card;
  return [
    `Oberon Pro ${version} speed check`,
    '',
    `System: ${system}`,
    `Processor: ${processor}, ${threads} threads`,
    `Memory: ${memory} GB`,
    `Graphics: ${card}`,
    `Effects: ${r.effects ? 'drawn' : 'could not be drawn'}`,
    '',
    'Playing a 1080p edit with effects, text and a small picture:',
    ...CHECK_LINES.map((lines) => `  ${lines}p: ${timingText(r.play[lines])}`),
    `Playing 4K at 60 fps: ${timingText(r.uhd)}`,
    '',
    `Exact picture after a stop: 1080p ${Math.round(r.exact.hd)} ms, 4K ${Math.round(r.exact.uhd)} ms`,
    `Pictures for dragging: ${Math.round(r.strip)} a second`,
    '',
    'Exporting that edit at 1080p:',
    `  Processor: ${timingText(r.exports.processor)}`,
    `  Graphics card: ${byCard ? `${byCard.encoder}, ${timingText(byCard)}` : r.cardFailed ? 'gave up' : 'none that works'}`,
    '',
    `Settings now: preview ${playName(now)}, lighter copies ${now.copies ? 'on' : 'off'}, exports by ${makerName(now.encoder).toLowerCase()}`,
  ].join('\n');
}
