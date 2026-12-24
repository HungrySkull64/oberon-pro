'use strict';
// Choosing how sharp the preview is, from the button above the picture or its
// right-click menu. It suits this computer, so it is kept here and not in projects.
const QUALITY_KEY = 'wavecut.preview';
const QUALITY_NAMES = { 1080: 'Full (1080p)', 720: 'High (720p)', 540: 'Medium (540p)', 360: 'Low (360p)' };

function loadQuality() {
  try {
    const { level, lighter, effects } = JSON.parse(localStorage.getItem(QUALITY_KEY)) || {};
    if (QUALITY_LEVELS.includes(level)) quality.level = level;
    quality.lighter = lighter === true;
    quality.effects = effects !== false;
  } catch {
    /* nothing chosen yet */
  }
}

function showQuality() {
  const level = quality.level === 'auto' ? 'Auto' : `${quality.level}p`;
  $('v-quality').textContent = quality.effects ? level : `${level} · effects off`;
  sayAs($('v-quality'), `Preview quality: ${$('v-quality').textContent}`);
}

function changeQuality(change) {
  Object.assign(quality, change);
  const { level, lighter, effects } = quality;
  localStorage.setItem(QUALITY_KEY, JSON.stringify({ level, lighter, effects }));
  showQuality();
  useQuality();
}

// Draws the preview again at the size that is right now.
function useQuality() {
  programResize();
  if (view.mode === 'source') resizeSource();
}

const qualityItems = () => [
  { heading: 'Preview quality' },
  {
    label: 'Automatic',
    title: 'As sharp as the preview is big',
    checked: quality.level === 'auto',
    action: () => changeQuality({ level: 'auto' }),
  },
  ...QUALITY_LEVELS.map((level) => ({
    label: QUALITY_NAMES[level],
    checked: quality.level === level,
    action: () => changeQuality({ level }),
  })),
  {
    label: 'Lighter while playing',
    title: 'Half as sharp while it plays, sharp again when it stops',
    checked: quality.lighter,
    action: () => changeQuality({ lighter: !quality.lighter }),
  },
  {
    label: 'Show effects',
    title: 'Turn off to spare the graphics card. Exports always have them.',
    checked: quality.effects,
    action: () => changeQuality({ effects: !quality.effects }),
  },
  prepareItem(),
  ...lightCopyItems(),
  speedCheckItem(),
  { line: true },
];

$('v-quality').addEventListener('click', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  openMenu(r.left, r.bottom + 4, qualityItems().slice(0, -1));
});

// On automatic, a much bigger or smaller viewer needs another size. Not while it
// is still being dragged, and not in the middle of playing.
let roomTimer = null;
function checkRoom() {
  if (activeMode().playing()) return;
  const before = quality.still();
  const { width, height } = $('frame').getBoundingClientRect();
  if (!height) return;
  quality.shown = Math.max(height, (width * 9) / 16) * devicePixelRatio;
  if (quality.still() !== before) useQuality();
}
new ResizeObserver(() => {
  clearTimeout(roomTimer);
  roomTimer = setTimeout(checkRoom, 300);
}).observe($('frame'));

loadQuality();
showQuality();
sizeProgram();
