'use strict';
// Looking closer at the picture: scroll on it to zoom in around the pointer,
// drag to look around, double-click (or H) to fit it again. Only the view
// changes, never the edit.
const viewZoom = {
  z: 1,
  x: 0,
  y: 0,
  apply() {
    if (this.z <= 1.001) {
      this.z = 1;
      this.x = 0;
      this.y = 0;
    }
    const f = $('frame');
    // Keep the picture covering the frame: no panning past its edges.
    const mx = (f.clientWidth * (this.z - 1)) / 2;
    const my = (f.clientHeight * (this.z - 1)) / 2;
    this.x = Math.max(-mx, Math.min(mx, this.x));
    this.y = Math.max(-my, Math.min(my, this.y));
    const tf = this.z === 1 ? '' : `translate(${this.x}px, ${this.y}px) scale(${this.z})`;
    for (const id of ['canvas', 'still']) $(id).style.transform = tf;
    f.classList.toggle('zoomed', this.z > 1);
    showOnPicture();
    guides.show();
    $('v-zoom').textContent = this.z === 1 ? 'Fit' : `${Math.round(this.z * 100)}%`;
    sayAs($('v-zoom'), `Picture zoom: ${$('v-zoom').textContent}`);
  },
  // Zoom by factor k, keeping the point under (cx, cy) still.
  by(k, cx, cy) {
    const f = $('frame').getBoundingClientRect();
    const px = (cx ?? f.left + f.width / 2) - (f.left + f.width / 2);
    const py = (cy ?? f.top + f.height / 2) - (f.top + f.height / 2);
    const z = Math.max(1, Math.min(8, this.z * k));
    const r = z / this.z;
    this.x = px - (px - this.x) * r;
    this.y = py - (py - this.y) * r;
    this.z = z;
    this.apply();
  },
  fit() {
    this.z = 1;
    this.apply();
  },
};

$('frame').addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    viewZoom.by(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY);
  },
  { passive: false },
);

let viewPan = null;

$('frame').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || viewZoom.z === 1) return;
  $('frame').setPointerCapture(e.pointerId);
  viewPan = { x0: e.clientX, y0: e.clientY, x: viewZoom.x, y: viewZoom.y };
  $('frame').classList.add('panning');
});

$('frame').addEventListener('pointermove', (e) => {
  if (!viewPan) return;
  viewZoom.x = viewPan.x + (e.clientX - viewPan.x0);
  viewZoom.y = viewPan.y + (e.clientY - viewPan.y0);
  viewZoom.apply();
});

const endPan = () => {
  viewPan = null;
  $('frame').classList.remove('panning');
};
$('frame').addEventListener('pointerup', endPan);
$('frame').addEventListener('pointercancel', endPan);
$('frame').addEventListener('dblclick', () => viewZoom.fit());
$('v-zoom').addEventListener('click', () => (viewZoom.z === 1 ? viewZoom.by(2) : viewZoom.fit()));
$('v-zoom-in').addEventListener('click', () => viewZoom.by(1.5));
$('v-zoom-out').addEventListener('click', () => viewZoom.by(1 / 1.5));
