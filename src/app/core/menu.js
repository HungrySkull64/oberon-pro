'use strict';
// Small pop-up menus (right-clicks, the Layout button). `picture` is an element
// shown before the label.
// Items: { label, action, checked, disabled, keys, title, picture }, { heading }, { line: true } or
// { input: placeholder, action(text) }.

let menuEl = null;

function closeMenu() {
  if (menuEl) menuEl.remove();
  menuEl = null;
}

function openMenu(x, y, items) {
  closeMenu();
  menuEl = document.createElement('div');
  menuEl.className = 'menu';
  for (const it of items) menuEl.append(menuItem(it));
  document.body.append(menuEl);
  // Keep it inside the window.
  menuEl.style.left = `${Math.max(4, Math.min(x, innerWidth - menuEl.offsetWidth - 4))}px`;
  menuEl.style.top = `${Math.max(4, Math.min(y, innerHeight - menuEl.offsetHeight - 4))}px`;
}

function menuItem(it) {
  if (it.line) {
    const d = document.createElement('div');
    d.className = 'menu-line';
    return d;
  }
  if (it.heading) {
    const d = document.createElement('div');
    d.className = 'menu-head';
    d.textContent = it.heading;
    return d;
  }
  if (it.input) {
    const f = document.createElement('input');
    f.className = 'menu-input';
    f.placeholder = it.input;
    f.maxLength = 40;
    f.addEventListener('keydown', (e) => {
      e.stopPropagation(); // typing here isn't a shortcut
      if (e.key === 'Escape') closeMenu();
      if (e.key === 'Enter' && f.value.trim()) {
        const v = f.value.trim();
        closeMenu();
        it.action(v);
      }
    });
    return f;
  }
  const b = document.createElement('button');
  b.className = 'menu-item';
  b.disabled = !!it.disabled;
  const tick = document.createElement('span');
  tick.className = 'tick';
  tick.textContent = it.checked ? '✓' : '';
  b.append(tick, ...(it.picture ? [it.picture] : []), document.createTextNode(it.label));
  if (it.title) b.title = it.title;
  if (it.keys) {
    const k = document.createElement('kbd');
    k.textContent = it.keys;
    b.append(k);
  }
  b.addEventListener('click', () => {
    closeMenu();
    it.action();
  });
  return b;
}

window.addEventListener(
  'pointerdown',
  (e) => {
    if (menuEl && !menuEl.contains(e.target)) closeMenu();
  },
  true,
);
window.addEventListener(
  'keydown',
  (e) => {
    if (menuEl && e.key === 'Escape') {
      e.stopPropagation();
      closeMenu();
    }
  },
  true,
);
window.addEventListener('blur', closeMenu);
