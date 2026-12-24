'use strict';
// A short look around for someone who opens the app for the first time ever: it is
// offered once their first new project is there, and never again after that.
const tour = {
  due: false, // still to be offered; only ever true while the app is open for the first time
  stop: -1, // which of TOUR_STOPS shows, or -1 for the question
};

function offerTour() {
  if (!tour.due) return;
  tour.due = false;
  showTourStop(-1);
  blockBehind($('tour'), true);
  $('tour-next').focus();
}

function endTour() {
  $('tour').hidden = true;
  blockBehind($('tour'), false);
}

function showTourStop(n) {
  tour.stop = n;
  const asking = n < 0;
  const last = n === TOUR_STOPS.length - 1;
  const { title, text } = asking
    ? {
        title: 'First time here?',
        text: 'Would you like a quick look around? It shows where the tools are and what they do, and takes about a minute.',
      }
    : TOUR_STOPS[n];
  $('tour').hidden = false;
  $('tour').classList.toggle('asking', asking);
  $('tour-title').textContent = title;
  $('tour-text').textContent = text;
  $('tour-count').textContent = asking ? '' : `${n + 1} of ${TOUR_STOPS.length}`;
  $('tour-back').hidden = n < 1;
  $('tour-end').hidden = last;
  $('tour-end').textContent = asking ? 'No thanks' : 'Skip the rest';
  $('tour-next').textContent = asking ? 'Show me around' : last ? 'Start editing' : 'Next';
  if (!asking) for (const id of TOUR_STOPS[n].panels || []) showPanel(id);
  placeTour();
}

function tourTarget({ panels = [], ids = [] }) {
  const parts = [...panels.map((id) => PANELS[id].el.closest('.dock-group')), ...ids.map($)];
  return boxAround(parts.map((el) => el.getBoundingClientRect()));
}

function placeTour() {
  if ($('tour').hidden || tour.stop < 0) return;
  const box = tourTarget(TOUR_STOPS[tour.stop]);
  const card = $('tour-card');
  const at = besideBox(box, { w: card.offsetWidth, h: card.offsetHeight }, { w: innerWidth, h: innerHeight });
  card.style.left = `${at.left}px`;
  card.style.top = `${at.top}px`;
  const light = $('tour-light').style;
  light.left = `${box.left}px`;
  light.top = `${box.top}px`;
  light.width = `${box.right - box.left}px`;
  light.height = `${box.bottom - box.top}px`;
}

function goOnTour(by) {
  const n = tour.stop + by;
  if (n >= TOUR_STOPS.length) endTour();
  else if (n >= 0) {
    showTourStop(n);
    $('tour-next').focus();
  }
}

$('tour-next').addEventListener('click', () => goOnTour(1));
$('tour-back').addEventListener('click', () => goOnTour(-1));
$('tour-end').addEventListener('click', endTour);
window.addEventListener('resize', placeTour);

window.addEventListener(
  'keydown',
  (e) => {
    if ($('tour').hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') endTour();
    else if (e.key === 'ArrowRight' && tour.stop >= 0 && tour.stop < TOUR_STOPS.length - 1) goOnTour(1);
    else if (e.key === 'ArrowLeft') goOnTour(-1);
  },
  true,
);
