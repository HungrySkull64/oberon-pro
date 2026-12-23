'use strict';
// The Looks panel: every look (look-list.js) as a small picture of what it does to the
// clip being graded. Rest the mouse on one to try it on in the preview, click to use it.

const TILE_WIDE = 176; // pixels across a small picture
const LOOKS_REST = 250; // ms without a change before the small pictures are drawn again
const LOOKS_BUSY = 8; // ms at a time spent drawing them, so nothing stutters
const TRY_REST = 120; // ms the mouse must rest before a look is tried on

const looksPanel = {
  find: '',
  closed: new Set(), // groups folded shut
  tiles: [], // { look, canvas, seen, drawn }
  timer: 0,
  gpu: undefined, // its own, as pictures of another size in the shared one would slow the preview
  sign: '', // what the small pictures were last drawn for

  // Something changed: draw them again once things are calm.
  due() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.refresh(), LOOKS_REST);
  },
  refresh() {
    if (!$('looks').offsetParent || prog.playing || tryOn.id !== null) return;
    const c = gradedClip();
    const shown = c && exactProg.shown?.canvases.get(c.id);
    const steps = c ? gradeOf(c.effects) : [];
    const sign = `${c?.id}|${shown ? exactProg.shown.t : ''}|${JSON.stringify(steps)}|${project.w}x${project.h}`;
    if (sign !== this.sign) for (const t of this.tiles) t.drawn = false;
    Object.assign(this, { sign, clip: c, base: smallScene(shown) });
    this.work();
  },
  // Draws those in sight, a few at a time.
  work() {
    const t0 = performance.now();
    for (const t of this.tiles) {
      if (t.drawn || !t.seen) continue;
      if (performance.now() - t0 > LOOKS_BUSY) {
        requestAnimationFrame(() => this.work());
        return;
      }
      drawLookTile(t);
    }
  },
};

// The clip's picture without effects, small, or the library's sunset without a clip.
function smallScene(shown) {
  const cv = sized(TILE_WIDE, Math.round((TILE_WIDE * project.h) / project.w));
  if (shown) cv.getContext('2d').drawImage(shown, 0, 0, cv.width, cv.height);
  else drawFitted(cv.getContext('2d'), sampleScene(false));
  return cv;
}

function drawLookTile(tile) {
  tile.drawn = true;
  const { base, clip } = looksPanel;
  const { canvas: cv, look } = tile;
  Object.assign(cv, { width: base.width, height: base.height });
  const t = clip ? adjustTime(clip) : 0;
  const steps = gradeOf(look.effects(clip ? clip.effects : [])).filter((e) => e.on);
  let picture = base;
  try {
    if (looksPanel.gpu === undefined || looksPanel.gpu?.lost()) looksPanel.gpu = createFxGpu();
    const drawn = steps.map((e) => effectStep(e, t));
    picture = looksPanel.gpu?.run(base, drawn, base.width / unitFrame(project).w, t) || base;
  } catch {
    /* the preview says so if the graphics card can't */
  }
  cv.getContext('2d').drawImage(picture, 0, 0);
}

const looksInSight = new IntersectionObserver((list) => {
  for (const { target, isIntersecting } of list) target.tile.seen = isIntersecting;
  looksPanel.due();
});

// ---------- Tiles ----------

function lookTile(look, stars) {
  const el = make('div', 'look-tile');
  const use = make('button', 'look-use');
  const cv = sized(TILE_WIDE, Math.round((TILE_WIDE * project.h) / project.w));
  use.append(cv, make('span', '', look.name));
  use.title = `${look.name}: click to use it · right-click for more`;
  use.addEventListener('click', () => useLook(look));
  let resting = 0;
  const start = () => {
    clearTimeout(resting);
    resting = setTimeout(() => {
      const c = gradedClip();
      if (c && view.mode === 'timeline') tryOn.start(c, look.effects(c.effects));
    }, TRY_REST);
  };
  const stop = () => {
    clearTimeout(resting);
    tryOn.stop();
  };
  use.addEventListener('pointerenter', start);
  use.addEventListener('pointerleave', stop);
  use.addEventListener('blur', stop);
  use.addEventListener('focus', () => use.matches(':focus-visible') && start());
  const starred = stars.has(look.key);
  const star = make('button', `look-star${starred ? ' on' : ''}`, starred ? '★' : '☆');
  star.title = starred ? 'Take the star off' : 'Star it, to keep it at the top';
  star.setAttribute('aria-label', `Star ${look.name}`);
  star.setAttribute('aria-pressed', starred);
  star.addEventListener('click', () => {
    starLook(look.key);
    renderLooks();
  });
  el.append(use, star);
  el.addEventListener('contextmenu', (ev) => lookTileMenu(ev, look));
  el.tile = { look, canvas: cv, seen: false, drawn: false };
  looksPanel.tiles.push(el.tile);
  looksInSight.observe(el);
  return el;
}

function useLook(look) {
  tryOn.stop();
  const c = gradedClip();
  if (!c) {
    setStatusHint('Put the playhead on a clip first');
    return;
  }
  const effects = look.effects(c.effects);
  gradePanel.step = (look.file ? effects.find((e) => e.type === 'lut') : gradeOf(effects).at(-1))?.id;
  changeEffects(c, effects);
  setStatusHint(`${look.name} on ${clipName(c)}`);
}

function lookTileMenu(ev, look) {
  ev.preventDefault();
  const starred = starredLooks().has(look.key);
  const items = [
    { heading: look.name },
    { label: 'Use it', action: () => useLook(look) },
    { label: starred ? 'Take the star off' : 'Star it', action: () => (starLook(look.key), renderLooks()) },
  ];
  const forget = () => {
    if (look.file) forgetLut(look.file);
    else ownGrades.put(look.name, null);
    renderLooks();
  };
  if (look.file || look.own) items.push({ line: true }, { label: 'Take it out of Looks', action: forget });
  openMenu(ev.clientX, ev.clientY, items);
}

// Keeps clip c's grade under a name, in Yours.
function keepGrade(c, name) {
  const steps = copiedSteps(gradeOf(c.effects), adjustTime(c)).map(({ id, ...e }) => e);
  if (!steps.length) {
    setStatusHint('There is no grade on this clip yet');
    return;
  }
  ownGrades.put(name, steps);
  renderLooks();
  setStatusHint(`Kept "${name}". You'll find it in Looks, in any project`);
}

// ---------- The panel ----------

function renderLooks() {
  tryOn.stop();
  looksInSight.disconnect();
  looksPanel.tiles = [];
  const stars = starredLooks();
  const groups = lookGroups(offeredLuts(), looksPanel.find);
  const parts = groups.map(([name, looks]) => {
    const part = make('details', 'look-group');
    part.open = !!looksPanel.find || !looksPanel.closed.has(name);
    part.addEventListener('toggle', () => {
      if (looksPanel.find) return;
      if (part.open) looksPanel.closed.delete(name);
      else looksPanel.closed.add(name);
    });
    const title = make('summary', '', name);
    title.append(make('span', 'lib-count', String(looks.length)));
    const grid = make('div', 'look-grid');
    grid.append(...looks.map((l) => lookTile(l, stars)));
    part.append(title, grid);
    return part;
  });
  $('looks-list').replaceChildren(...parts);
  if (!parts.length) $('looks-list').append(make('div', 'fx-empty', 'No look by that name'));
  looksPanel.due();
}

async function addLookFiles(folder) {
  const first = await pickLutFiles(folder);
  if (!first) return;
  looksPanel.closed.delete(first.folder || 'Look files');
  renderLooks();
}

function buildLooks() {
  const find = $('looks-find');
  find.addEventListener('input', () => {
    looksPanel.find = find.value;
    renderLooks();
  });
  find.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here isn't a shortcut
    if (e.key !== 'Escape') return;
    find.value = looksPanel.find = '';
    renderLooks();
    find.blur();
  });
  $('looks-add').addEventListener('click', () => {
    const r = $('looks-add').getBoundingClientRect();
    openMenu(r.left, r.bottom + 2, [
      { label: 'Look files (.cube)…', action: () => addLookFiles(false) },
      { label: 'A folder of looks…', title: 'With the folders in it as groups', action: () => addLookFiles(true) },
    ]);
  });
  renderLooks();
}
