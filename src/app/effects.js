'use strict';
// Effect Controls: the selected clip's motion, opacity, volume and
// transitions. Drag a value sideways to scrub it, as in Premiere, or click
// and type. Each change is one undo step.

const FX_ROWS = [
  { group: 'Motion', key: 'x', label: 'Position X', unit: 'px', step: 1, video: true },
  { group: 'Motion', key: 'y', label: 'Position Y', unit: 'px', step: 1, video: true },
  { group: 'Motion', key: 'scale', label: 'Scale', unit: '%', step: 0.5, min: 0, max: 1000, video: true },
  { group: 'Motion', key: 'rotation', label: 'Rotation', unit: '°', step: 0.5, video: true },
  { group: 'Opacity', key: 'opacity', label: 'Opacity', unit: '%', step: 0.5, min: 0, max: 100, video: true },
  { group: 'Volume', key: 'volume', label: 'Level', unit: 'dB', step: 0.1, min: -60, max: 15, sound: true },
  { group: 'Transitions', key: 'tin', label: 'In', unit: 's', step: 1 / 30, min: 0, max: 30, clip: true, fixed: 2 },
  { group: 'Transitions', key: 'tout', label: 'Out', unit: 's', step: 1 / 30, min: 0, max: 30, clip: true, fixed: 2 },
];
const FX_DEFAULTS = newFx();

function selectedClip() {
  return tl.selected.size === 1 ? clipById([...tl.selected][0]) : null;
}

function fxValue(c, row) { return row.clip ? c[row.key] : c.fx[row.key]; }

function setFx(c, row, v, live) {
  if (row.min !== undefined) v = Math.max(row.min, v);
  if (row.max !== undefined) v = Math.min(row.max, v);
  if (row.clip) c[row.key] = v; else c.fx[row.key] = v;
  if (live) {
    // While scrubbing: just redraw the picture and the waveform.
    if (row.key === 'volume' || row.clip) renderClips();
    if (!prog.playing) showProgramExact();
  } else timelineChanged();
}

function renderEffects() {
  const box = $('fx-body');
  if (!box) return;
  box.replaceChildren();
  const c = selectedClip();
  if (!c) {
    const p = document.createElement('div');
    p.className = 'fx-empty';
    p.textContent = tl.selected.size > 1 ? 'Select one clip to see its effects' : 'Select a clip on the timeline';
    box.append(p);
    return;
  }
  const title = document.createElement('div');
  title.className = 'fx-title';
  title.textContent = c.m.name;
  box.append(title);
  const isVideo = trackKind(c.track) === 'video';
  let group = null;
  for (const row of FX_ROWS) {
    if (row.video && !isVideo) continue;
    if (row.sound && !hasSound({ ...c, disabled: false })) continue;
    if (row.group !== group) {
      group = row.group;
      const g = document.createElement('div');
      g.className = 'fx-group';
      g.textContent = group;
      if (group !== 'Transitions') {
        const reset = document.createElement('button');
        reset.className = 'fx-reset';
        reset.textContent = '↺';
        reset.title = `Reset ${group}`;
        reset.addEventListener('click', () => {
          commit();
          for (const r of FX_ROWS) if (r.group === group && !r.clip) c.fx[r.key] = FX_DEFAULTS[r.key];
          timelineChanged();
        });
        g.append(reset);
      }
      box.append(g);
    }
    box.append(fxRow(c, row));
  }
  const hint = document.createElement('div');
  hint.className = 'fx-hint';
  hint.textContent = 'Drag a value sideways to change it. Transitions: Ctrl+D adds a 1 s cross dissolve.';
  box.append(hint);
}

function fxRow(c, row) {
  const r = document.createElement('div');
  r.className = 'fx-row';
  const label = document.createElement('span');
  label.textContent = row.label;
  const val = document.createElement('input');
  val.className = 'fx-val';
  const show = () => {
    const v = fxValue(c, row);
    val.value = `${row.fixed ? v.toFixed(row.fixed) : +v.toFixed(1)}`;
  };
  show();
  const unit = document.createElement('span');
  unit.className = 'fx-unit';
  unit.textContent = row.unit;
  // Drag to scrub.
  let scrubbing = null;
  val.addEventListener('pointerdown', (e) => {
    if (document.activeElement === val) return;
    e.preventDefault();
    scrubbing = { x0: e.clientX, v0: fxValue(c, row), moved: false };
    val.setPointerCapture(e.pointerId);
  });
  val.addEventListener('pointermove', (e) => {
    if (!scrubbing) return;
    const dx = e.clientX - scrubbing.x0;
    if (!scrubbing.moved && Math.abs(dx) < 2) return;
    if (!scrubbing.moved) { commit(); scrubbing.moved = true; }
    setFx(c, row, scrubbing.v0 + dx * row.step * (e.shiftKey ? 10 : 1), true);
    show();
  });
  val.addEventListener('pointerup', () => {
    if (!scrubbing) return;
    const moved = scrubbing.moved;
    scrubbing = null;
    if (moved) timelineChanged(); else { val.focus(); val.select(); }
  });
  val.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here isn't a shortcut
    if (e.key === 'Enter') val.blur();
    if (e.key === 'Escape') { show(); val.blur(); }
  });
  val.addEventListener('change', () => {
    const v = parseFloat(val.value);
    if (Number.isFinite(v)) { commit(); setFx(c, row, v, false); } else show();
  });
  r.append(label, val, unit);
  return r;
}

// Left panel tabs: Media / Effect Controls (Shift+1 / Shift+5, as in Premiere).
function showPanel(name) {
  $('panel-media').classList.toggle('active', name === 'media');
  $('panel-fx').classList.toggle('active', name === 'fx');
  $('bin').classList.toggle('show-fx', name === 'fx');
}
$('panel-media').addEventListener('click', () => showPanel('media'));
$('panel-fx').addEventListener('click', () => showPanel('fx'));

// Clicking a clip on the timeline brings up its Effect Controls.
lanesEl.addEventListener('pointerdown', (e) => {
  if (tl.tool === 'select' && e.target.closest('.tl-clip') && !e.shiftKey && !e.ctrlKey) showPanel('fx');
});
