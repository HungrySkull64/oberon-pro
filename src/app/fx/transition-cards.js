'use strict';
// Transitions in the Adjust panel: a card for each end of the selected clip, or
// a section of its own for the transition picked on the timeline.

function transitionCards(c) {
  return ['tin', 'tout']
    .map((end) => ({ end, holder: transitionHolder(c, end) }))
    .filter(({ holder }) => hasTransition(holder))
    .map(({ end, holder }) => {
      const joined = joinsClips(holder);
      const start = joined ? 'From the clip before' : 'Start';
      const finish = joined ? 'Into the next clip' : 'End';
      return transitionCard([holder], end === 'tin' ? start : finish);
    });
}

// The panel for a picked transition: `holders` is it, and its linked half's.
function transitionPanel(holders) {
  const [first] = holders;
  const { clip, side } = first;
  const between = joinsClips(first)
    ? `Between ${clipName(prevAdjacent(clip))} and ${clipName(clip)}`
    : `At the ${side === 'tin' ? 'start' : 'end'} of ${clipName(clip)}`;
  const card = transitionCard(holders, holders.length > 1 ? 'Picture and sound' : 'Transition');
  return [make('div', 'fx-title', transitionName(first)), make('div', 'fx-under-title', between), card];
}

// One card changes all of `holders` alike; picture and sound each have their own style.
function transitionCard(holders, title) {
  const card = make('div', 'fx-card trans');
  const head = make('div', 'fx-head');
  head.append(
    make('span', 'fx-name', title),
    iconButton('✕', 'Remove', () => removeTransitions(holders)),
  );
  card.append(head);
  const picture = holders.find(({ clip }) => trackKind(clip.track) === 'video');
  if (picture) card.append(...pictureControls(picture));
  const sound = holders.find((h) => trackKind(h.clip.track) === 'audio' && joinsClips(h));
  if (sound) card.append(soundStyleRow(sound));
  const longest = picture ? 5 : 30; // seconds on the slider; more can be typed
  card.append(
    transitionRow(holders, '', (key) =>
      num(key, 'Length', DEFAULT_TRANSITION, [frameDur(), longest], 's', {
        step: frameDur(),
        soft: true,
        floor: frameDur(),
        places: 2,
      }),
    ),
    transitionRow(holders, 'Pace', (key) => pick(key, 'Runs', 'even', PACES)),
  );
  if (holders.every(joinsClips))
    card.append(transitionRow(holders, 'At', (key) => num(key, 'Before the cut', 50, [0, 100], '%', { step: 1 })));
  return card;
}

function pictureControls(holder) {
  const { clip, side } = holder;
  const styles = TRANSITIONS.map((t) => [t.type, t.name]);
  const rows = [transitionRow([holder], 'Kind', (key) => pick(key, 'Style', 'dissolve', styles))];
  if (TRANSITION_BY_TYPE.get(clip[`${side}Kind`] || 'dissolve').dirs)
    rows.push(transitionRow([holder], 'Dir', (key) => pick(key, 'Moves', 'left', DIRECTIONS)));
  return rows;
}

// How one sound turns into the next: a crossfade, or one of the blends for songs.
function soundStyleRow({ clip }) {
  return controlRow(pick('tinKind', 'Sound', 'dissolve', SOUND_STYLES), {
    get: () => soundStyleOf(clip),
    set: (v) => setSoundStyle(clip, v),
    done: timelineChanged,
  });
}

// A control for something kept on the clips themselves: `name` is what follows
// 'tin' or 'tout' in its key, and control(key) describes it.
function transitionRow(holders, name, control) {
  const [{ clip, side }] = holders;
  const p = control(`${side}${name}`);
  return controlRow(p, {
    get: () => clip[p.key] ?? p.v,
    set: (v) => {
      for (const h of holders) h.clip[`${h.side}${name}`] = v;
      renderClips();
      redrawProgram();
    },
    done: timelineChanged,
  });
}
