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
  menuEl = make('div', 'menu');
  menuEl.setAttribute('role', 'menu');
  for (const it of items) menuEl.append(menuItem(it));
  document.body.append(menuEl);
  // Keep it inside the window.
  menuEl.style.left = `${Math.max(4, Math.min(x, innerWidth - menuEl.offsetWidth - 4))}px`;
  menuEl.style.top = `${Math.max(4, Math.min(y, innerHeight - menuEl.offsetHeight - 4))}px`;
}

function menuItem(it) {
  if (it.line) return make('div', 'menu-line');
  if (it.heading) return make('div', 'menu-head', it.heading);
  if (it.input) {
    const f = make('input', 'menu-input');
    f.placeholder = it.input;
    sayAs(f, it.input);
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
  const b = make('button', 'menu-item');
  b.disabled = !!it.disabled;
  b.setAttribute('role', it.checked === undefined ? 'menuitem' : 'menuitemcheckbox');
  if (it.checked !== undefined) b.setAttribute('aria-checked', !!it.checked);
  const tick = make('span', 'tick', it.checked ? '✓' : '');
  tick.setAttribute('aria-hidden', true);
  b.append(tick, ...(it.picture ? [it.picture] : []), document.createTextNode(it.label));
  if (it.title) b.title = it.title;
  if (it.keys) {
    const k = make('kbd', '', it.keys);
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
