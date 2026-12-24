'use strict';
// Has a lighter copy made of heavy videos, in the background, and lets the preview
// use it. Sound, exports and saved frames always come from the original. Whether to
// do so suits this computer, so it is kept here and not in projects.
const LIGHT_KEY = 'wavecut.light-copies';
const lightCopies = { on: localStorage.getItem(LIGHT_KEY) !== 'off', bytes: 0, making: null };

const countLightBytes = () =>
  ob.lightCopy.bytes().then(
    (bytes) => {
      lightCopies.bytes = bytes;
    },
    () => {},
  );

// Makes the copies that are missing, one after another. Call it when there may be some.
const makeLightCopies = newestWins(async () => {
  while (lightCopies.on && !speedCheck.job) {
    const m = nextToLighten(media, new Set(tl.clips.map((c) => c.m)));
    if (!m) return;
    await makeLightCopy(m);
  }
});

async function makeLightCopy(m) {
  const { path } = m;
  lightCopies.making = m;
  m.light = { made: 0 };
  renderBin();
  try {
    const { width, height, fpsNum, fpsDen } = m.info.video;
    const video = { width, height, fpsNum, fpsDen, duration: m.info.duration, deep: isDeep(m) };
    const file = await ob.lightCopy.make(path, video);
    if (m.path !== path) return; // it was pointed to another file meanwhile
    m.light = file && lightCopies.on ? { file } : null;
    if (m.light) lightCopyReady(m);
  } catch (e) {
    if (m.path !== path) return;
    m.light = { failed: true };
    setStatusHint(`No lighter copy of ${m.name}: ${e.message.replace(/^.*Error: /, '')}`);
  } finally {
    lightCopies.making = null;
    countLightBytes();
    renderBin();
  }
}

// What is open now starts to use it, unless it is playing: then the next time.
function lightCopyReady(m) {
  if (src.m === m && !activeMode().playing()) resizeSource();
}

ob.lightCopy.onProgress((path, made) => {
  const m = lightCopies.making;
  if (!m || m.path !== path) return;
  if (!media.includes(m)) {
    ob.lightCopy.stop(); // removed, or another project was opened
    return;
  }
  m.light = { made };
  showLightProgress(m);
});

function useLightCopies(on) {
  lightCopies.on = on;
  localStorage.setItem(LIGHT_KEY, on ? 'on' : 'off');
  if (!on) ob.lightCopy.stop();
  for (const m of media) m.light = null;
  renderBin();
  useQuality();
  makeLightCopies();
}

async function deleteLightCopies() {
  useLightCopies(false);
  await ob.lightCopy.delete();
  await countLightBytes();
  setStatusHint('Lighter copies deleted. Your own files are untouched.');
}

const inGigabytes = (bytes) => `${Math.max(0.1, bytes / 1024 ** 3).toFixed(1)} GB`;

const lightCopyItems = () => [
  {
    label: 'Lighter copies of heavy videos',
    title: 'Makes a smaller copy of 4K videos in the background, to edit smoothly. Exports use the original.',
    checked: lightCopies.on,
    action: () => useLightCopies(!lightCopies.on),
  },
  ...(lightCopies.bytes
    ? [
        {
          label: `Delete lighter copies (${inGigabytes(lightCopies.bytes)})`,
          title: 'Frees the room they take, and makes no more. Your own files stay.',
          action: deleteLightCopies,
        },
      ]
    : []),
];

countLightBytes();
