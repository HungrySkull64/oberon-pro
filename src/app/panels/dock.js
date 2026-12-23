'use strict';
// How the window is divided into panels, as plain data. No page elements here,
// so it can be tested on its own (test/dock.test.js); layout.js draws it.
//
// A layout is a tree. A split holds other parts side by side ('row') or
// stacked ('col') with their share of the space; a group holds one or more
// panels as tabs:
//   { split: 'row', sizes: [0.2, 0.8], kids: [ ... ] }
//   { tabs: ['media', 'effects'], active: 'media' }

const dockGroup = (...tabs) => ({ tabs, active: tabs[0] });
const dockSplit = (split, sizes, ...kids) => ({ split, sizes, kids });

// The layouts that come with the app. Adjust sits right beside Effects, so an
// effect is added and set in the same corner. After moving panels around here,
// see dockRenew. Color has the frame of Edit, so that nothing moves on the way in.
const DOCK_LAYOUTS = {
  Edit: () =>
    dockSplit(
      'col',
      [0.62, 0.38],
      dockSplit('row', [0.17, 0.2, 0.63], dockGroup('effects'), dockGroup('fx'), dockGroup('viewer')),
      dockSplit('row', [0.17, 0.83], dockGroup('media'), dockGroup('timeline')),
    ),
  Vertical: () =>
    dockSplit(
      'row',
      [0.7, 0.3],
      dockSplit(
        'col',
        [0.55, 0.45],
        dockSplit('row', [0.4, 0.3, 0.3], dockGroup('media'), dockGroup('effects'), dockGroup('fx')),
        dockGroup('timeline'),
      ),
      dockGroup('viewer'),
    ),
  Simple: () =>
    dockSplit(
      'col',
      [0.62, 0.38],
      dockGroup('viewer'),
      dockSplit('row', [0.22, 0.78], dockGroup('media', 'effects', 'fx'), dockGroup('timeline')),
    ),
  Cutting: () =>
    dockSplit(
      'col',
      [0.45, 0.55],
      dockSplit('row', [0.24, 0.22, 0.54], dockGroup('media', 'effects'), dockGroup('fx'), dockGroup('viewer')),
      dockGroup('timeline'),
    ),
  Effects: () =>
    dockSplit(
      'row',
      [0.24, 0.24, 0.52],
      dockGroup('effects', 'media'),
      dockGroup('fx'),
      dockSplit('col', [0.66, 0.34], dockGroup('viewer'), dockGroup('timeline')),
    ),
  Color: () =>
    dockSplit(
      'col',
      [0.62, 0.38],
      dockSplit('row', [0.17, 0.2, 0.63], dockGroup('looks', 'effects'), dockGroup('grade', 'fx'), dockGroup('viewer')),
      dockSplit('row', [0.17, 0.83], dockGroup('scopes', 'media'), dockGroup('timeline')),
    ),
  Gather: () =>
    dockSplit(
      'col',
      [0.7, 0.3],
      dockSplit('row', [0.45, 0.55], dockGroup('media', 'effects', 'fx'), dockGroup('viewer')),
      dockGroup('timeline'),
    ),
  // Edit with everything in its place: only the preview and the timeline give up some room.
  Sound: () =>
    dockSplit(
      'col',
      [0.62, 0.38],
      dockSplit(
        'row',
        [0.17, 0.2, 0.41, 0.22],
        dockGroup('effects'),
        dockGroup('fx'),
        dockGroup('sound'),
        dockGroup('viewer'),
      ),
      dockSplit('row', [0.17, 0.51, 0.32], dockGroup('media'), dockGroup('timeline'), dockGroup('mixer', 'loudness')),
    ),
};

// What each is good for, shown when the mouse rests on it in the Layout menu.
const LAYOUT_ABOUT = {
  Edit: 'A bit of everything',
  Vertical: 'A tall preview down the side, for vertical video',
  Simple: 'A big preview, with the other panels tucked together',
  Cutting: 'A tall timeline, for many tracks and fine cuts',
  Effects: 'Effects and their settings at full height, side by side',
  Color: 'A space of its own for grading: looks, steps, wheels and scopes. G goes in and out',
  Gather: 'Lots of room for Media, for sorting and marking clips before you edit',
  Sound: 'A space of its own for sound: a big waveform, a mixer and loudness. D goes in and out',
};

const dockCopy = (node) => JSON.parse(JSON.stringify(node));
const dockPanels = (node) => (node.tabs ? [...node.tabs] : node.kids.flatMap(dockPanels));

// The group that holds a panel, or null.
function dockFind(node, panel) {
  if (node.tabs) return node.tabs.includes(panel) ? node : null;
  for (const k of node.kids) {
    const g = dockFind(k, panel);
    if (g) return g;
  }
  return null;
}

// The group in the top left corner.
const dockCorner = (node) => (node.tabs ? node : dockCorner(node.kids[0]));

// Tree `to` with its borders where they are in `from`, as far as the same panels are
// before them: what is in both stays in its place.
function dockKeepBorders(to, from) {
  if (to.tabs || to.split !== from.split) return to;
  const shares = (k, i) => from.kids[i] && dockPanels(k).some((p) => dockFind(from.kids[i], p));
  const kids = to.kids.map((k, i) => (shares(k, i) ? dockKeepBorders(k, from.kids[i]) : k));
  const other = to.kids.findIndex((k, i) => !shares(k, i));
  const last = Math.min(to.kids.length, from.kids.length) - 1;
  const n = other < 0 ? last : Math.min(other, last);
  const sum = (sizes) => sizes.reduce((a, b) => a + b, 0);
  const kept = from.sizes.slice(0, n);
  const rest = to.sizes.slice(n);
  const scale = (1 - sum(kept)) / sum(rest);
  return { ...to, sizes: [...kept, ...rest.map((s) => s * scale)], kids };
}

// Drops empty groups, unwraps splits with one part left, folds a row inside a
// row (or a column inside a column) into it, and makes the sizes add up to 1.
function dockTidy(node) {
  if (node.tabs) {
    if (!node.tabs.length) return null;
    return { tabs: [...node.tabs], active: node.tabs.includes(node.active) ? node.active : node.tabs[0] };
  }
  const kids = [];
  const sizes = [];
  node.kids.forEach((k, i) => {
    const t = dockTidy(k);
    if (!t) return;
    if (t.split === node.split)
      t.kids.forEach((g, j) => {
        kids.push(g);
        sizes.push(node.sizes[i] * t.sizes[j]);
      });
    else {
      kids.push(t);
      sizes.push(node.sizes[i]);
    }
  });
  if (!kids.length) return null;
  if (kids.length === 1) return kids[0];
  const total = sizes.reduce((a, b) => a + b, 0);
  return { split: node.split, sizes: sizes.map((s) => s / total), kids };
}

function dockRemove(tree, panel) {
  const t = dockCopy(tree);
  const g = dockFind(t, panel);
  if (g) g.tabs = g.tabs.filter((p) => p !== panel);
  return dockTidy(t);
}

// Moves (or adds) a panel. `target` is a panel already in the layout, or null
// for the whole window. `side` is 'center' (join target's tabs), 'left',
// 'right', 'top' or 'bottom'. `share` is how much of the space it takes.
function dockPlace(tree, panel, target, side, share = target ? 0.5 : 0.25) {
  if (target === panel) {
    // Dropped on its own group: only splitting off from other tabs means anything.
    const others = dockFind(tree, panel).tabs.filter((p) => p !== panel);
    if (side === 'center' || !others.length) return tree;
    target = others[0];
  }
  const rest = dockRemove(tree, panel);
  if (!rest) return dockGroup(panel);
  if (side === 'center') {
    const g = dockFind(rest, target);
    g.tabs.push(panel);
    g.active = panel;
    return rest;
  }
  const split = side === 'left' || side === 'right' ? 'row' : 'col';
  const first = side === 'left' || side === 'top';
  const wrap = (node) =>
    first
      ? dockSplit(split, [share, 1 - share], dockGroup(panel), node)
      : dockSplit(split, [1 - share, share], node, dockGroup(panel));
  if (!target) return dockTidy(wrap(rest));
  const swap = (node) => {
    if (node.tabs) return node.tabs.includes(target) ? wrap(node) : node;
    return { ...node, kids: node.kids.map(swap) };
  };
  return dockTidy(swap(rest));
}

// The Mixer and Loudness go together, right of the timeline: a strip is as tall as its row.
function dockSound(tree, panel) {
  const other = panel === 'mixer' ? 'loudness' : 'mixer';
  if (dockFind(tree, other)) return dockPlace(tree, panel, other, 'center');
  return dockPlace(tree, panel, dockFind(tree, 'timeline') ? 'timeline' : null, 'right', 0.38);
}

// Puts a hidden panel back: beside the panels it usually sits with.
function dockRestore(tree, panel) {
  if (dockFind(tree, panel)) return tree;
  // The waveform wants width: a tab beside the preview.
  if (panel === 'sound' && dockFind(tree, 'viewer')) return dockPlace(tree, panel, 'viewer', 'center');
  if (panel === 'mixer' || panel === 'loudness') return dockSound(tree, panel);
  // The scopes are read while looking at the picture.
  if (panel === 'scopes' && dockFind(tree, 'viewer')) return dockPlace(tree, panel, 'viewer', 'bottom', 0.36);
  // The wheels want width, and room to see the picture.
  if (panel === 'grade' && dockFind(tree, 'timeline')) return dockPlace(tree, panel, 'timeline', 'top', 0.55);
  // Beside Effects, so a caption's style in Adjust stays in sight.
  const usual = panel === 'captions' ? ['effects', 'media', 'fx'] : ['media', 'effects', 'fx'];
  const near = usual.find((p) => p !== panel && dockFind(tree, p));
  return near ? dockPlace(tree, panel, near, 'center') : dockPlace(tree, panel, null, 'left', 0.2);
}

// A saved layout may be from another version or damaged: keep it only if it
// makes sense, dropping panels this version doesn't know. Returns null if not.
function dockCheck(node, known, required) {
  const seen = new Set();
  const clean = (n) => {
    if (n && Array.isArray(n.tabs)) {
      const tabs = n.tabs.filter((p) => known.includes(p) && !seen.has(p) && seen.add(p));
      return { tabs, active: n.active };
    }
    if (
      !n ||
      !['row', 'col'].includes(n.split) ||
      !Array.isArray(n.kids) ||
      !Array.isArray(n.sizes) ||
      n.kids.length !== n.sizes.length ||
      !n.sizes.every((s) => Number.isFinite(s) && s > 0)
    )
      throw new Error('bad layout');
    return { split: n.split, sizes: n.sizes, kids: n.kids.map(clean) };
  };
  try {
    const t = dockTidy(clean(node));
    return t && required.every((p) => dockFind(t, p)) ? t : null;
  } catch {
    return null;
  }
}

// ---------- When a layout that comes with the app changes ----------

// Raise this when panels move in DOCK_LAYOUTS, and add how they were to DOCK_WAS.
const DOCK_VERSION = 5;
const DOCK_WAS = {
  Edit: ['col(row(effects|viewer|fx)|row(media|timeline))'],
  Cutting: ['col(row(media|viewer|fx+effects)|timeline)'],
  Effects: ['row(effects+media|col(viewer|timeline)|fx)'],
  Color: [
    'col(row(effects+media|fx|col(viewer|scopes))|timeline)',
    'col(row(looks+effects+media|viewer)|row(grade+fx|scopes)|timeline)',
  ],
  Sound: [
    'col(row(effects+media|sound|col(viewer|fx))|timeline)',
    'col(row(effects+media|col(viewer|fx)|sound)|timeline)',
    'col(row(effects+media|fx|sound)|row(mixer|loudness|viewer)|timeline)',
  ],
};

// Which panel is where, leaving sizes out.
const dockShape = (node) => (node.tabs ? node.tabs.join('+') : `${node.split}(${node.kids.map(dockShape).join('|')})`);

// What to open with when `tree`, last used as layout `name`, was kept by an
// earlier version: the new form of that layout, unless its panels were moved
// around by hand. Resizing, or opening the Sound panel, doesn't count as moving.
function dockRenew(tree, name) {
  if (!Object.hasOwn(DOCK_WAS, name)) return tree;
  const opened = name !== 'Sound' && dockFind(tree, 'sound');
  if (!DOCK_WAS[name].includes(dockShape(opened ? dockRemove(tree, 'sound') : tree))) return tree;
  const fresh = DOCK_LAYOUTS[name]();
  if (!opened) return fresh;
  const t = dockRestore(fresh, 'sound');
  dockFind(t, 'viewer').active = 'viewer';
  return t;
}
