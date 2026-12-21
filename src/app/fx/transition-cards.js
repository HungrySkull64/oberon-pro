'use strict';
// A clip's transitions: putting them on, and their cards in the Adjust panel.

// The clip and side ('tin' or 'tout') that hold the transition at one end of c.
// Between two touching clips it belongs to the later one's start.
function transitionHolder(c, side) {
  const n = side === 'tout' && nextAdjacent(c);
  return n ? { clip: n, side: 'tin' } : { clip: c, side };
}

// Puts a transition on one end of a clip.
function setTransition(c, end, type) {
  const { clip, side } = transitionHolder(c, end);
  if (!(clip[side] > 0)) clip[side] = DEFAULT_TRANSITION;
  clip[`${side}Kind`] = type;
}

const transitionCards = (c) => ['tin', 'tout'].map((end) => transitionCard(c, end)).filter(Boolean);

function transitionCard(c, end) {
  const { clip, side } = transitionHolder(c, end);
  if (!(clip[side] > 0)) return null;
  const joined = side === 'tin' && prevAdjacent(clip);
  const card = make('div', 'fx-card trans');
  const head = make('div', 'fx-head');
  const start = joined ? 'From the clip before' : 'Start';
  const finish = joined ? 'Into the next clip' : 'End';
  head.append(
    make('span', 'fx-name', end === 'tin' ? start : finish),
    iconButton('✕', 'Remove', () => {
      commit();
      clip[side] = 0;
      timelineChanged();
    }),
  );
  card.append(head);
  // One control for something kept on the clip itself.
  const control = (p) =>
    card.append(
      controlRow(p, {
        get: () => clip[p.key] ?? p.v,
        set: (v) => {
          clip[p.key] = v;
          renderClips();
          redrawProgram();
        },
        done: timelineChanged,
      }),
    );
  if (trackKind(clip.track) === 'video') {
    control(
      pick(
        `${side}Kind`,
        'Style',
        'dissolve',
        TRANSITIONS.map((t) => [t.type, t.name]),
      ),
    );
    if (TRANSITION_BY_TYPE.get(clip[`${side}Kind`] || 'dissolve').dirs)
      control(pick(`${side}Dir`, 'Moves', 'left', DIRECTIONS));
  }
  control(
    num(side, 'Length', DEFAULT_TRANSITION, [frameDur(), 5], 's', {
      step: frameDur(),
      soft: true,
      floor: frameDur(),
      places: 2,
    }),
  );
  return card;
}
