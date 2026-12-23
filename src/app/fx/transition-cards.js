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

// The style, its ready-made settings, and its own controls.
function pictureControls(holder) {
  const def = TRANSITION_BY_TYPE.get(kindOf(holder));
  const styles = TRANSITIONS.map((t) => [t.type, t.name, t.group]);
  const rows = [
    clipControl(pick(`${holder.side}Kind`, 'Style', 'dissolve', styles), {
      get: () => kindOf(holder),
      set: (type) => setKind(holder, type),
    }),
  ];
  const now = asEffect(holder);
  rows.push(
    lookPicker(now, (look) => {
      commit();
      holder.clip[`${holder.side}Set`] = withLook(now, look).params;
      timelineChanged();
    }),
  );
  if (def.dirs) rows.push(transitionRow([holder], 'Dir', (key) => pick(key, 'Moves', 'left', DIRECTIONS)));
  const shown = def.params.filter((p) => !p.shown || p.shown(now.params));
  rows.push(...shown.filter((p) => !p.fold).map((p) => settingRow(holder, p)));
  for (const name of new Set(shown.flatMap((p) => p.fold || []))) {
    const folded = shown.filter((p) => p.fold === name).map((p) => settingRow(holder, p));
    rows.push(foldBox(`transition ${def.type} ${name}`, name, false, folded));
  }
  return rows;
}

const settingRow = (holder, p) =>
  clipControl(p, {
    get: () => settingOf(p, holder.clip[`${holder.side}Set`]),
    set: (v) => changeSetting(holder, p.key, v),
  });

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
  return clipControl(p, {
    get: () => clip[p.key] ?? p.v,
    set: (v) => {
      for (const h of holders) h.clip[`${h.side}${name}`] = v;
    },
  });
}

// A control whose changes show on the timeline and in the preview at once.
function clipControl(p, { get, set }) {
  const show = (v) => {
    set(v);
    renderClips();
    redrawProgram();
  };
  return controlRow(p, { get, set: show, done: timelineChanged });
}
