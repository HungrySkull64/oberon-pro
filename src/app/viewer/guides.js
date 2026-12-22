'use strict';
// Lines over the picture to help place things: thirds, the middle, and the safe
// area. Only for looking: they are never in the edit or an export. Which are on
// is kept between launches.
const GUIDES = { thirds: 'Thirds', middle: 'Middle', safe: 'Safe area' };
const GUIDES_KEY = 'wavecut.guides';

const guides = {
  el: make('div', 'guides'),
  on: new Set(),
  load() {
    try {
      this.on = new Set(JSON.parse(localStorage.getItem(GUIDES_KEY)).filter((g) => GUIDES[g]));
    } catch {
      /* none chosen yet */
    }
  },
  toggle(name) {
    if (!this.on.delete(name)) this.on.add(name);
    localStorage.setItem(GUIDES_KEY, JSON.stringify([...this.on]));
    this.show();
  },
  show() {
    const kinds = view.mode === 'timeline' ? [...this.on] : [];
    this.el.replaceChildren(...kinds.map((k) => make('div', `guide ${k}`)));
    const safe = this.el.querySelector('.safe');
    if (safe) for (const [side, m] of Object.entries(safeMargins(project))) safe.style[side] = `${m * 100}%`;
    // Follows the picture when it is zoomed, with lines that stay thin.
    const { z, x, y } = viewZoom;
    this.el.style.width = this.el.style.height = `${z * 100}%`;
    this.el.style.left = `calc(50% + ${x}px)`;
    this.el.style.top = `calc(50% + ${y}px)`;
  },
};

$('frame').append(guides.el);
guides.load();
