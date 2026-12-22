'use strict';
// Transitions as drawn on the timeline. Each clip shows the part that lies on it:
// a slope over its whole height, and at the top a grip with the name, which is
// what the mouse takes hold of (timeline/transition-drag.js).

function transitionTabs(c) {
  const tabs = [];
  const first = { clip: c, side: 'tin' };
  if (hasTransition(first)) tabs.push(transitionTab(first, 'in', c.tin * (1 - shareBefore(c))));
  const last = transitionHolder(c, 'tout');
  if (hasTransition(last))
    tabs.push(transitionTab(last, 'out', last.clip === c ? c.tout : last.clip.tin * shareBefore(last.clip)));
  // On a clip too short for both, each grip gives way so either can be reached.
  if (tabs.length === 2) {
    const [a, b] = tabs.map((tab) => parseFloat(tab.style.width));
    const room = Math.min(1, xOf(clipLen(c)) / (a + b));
    for (const tab of tabs) tab.style.setProperty('--grip', `${room * 100}%`);
  }
  return tabs;
}

function transitionTab(holder, end, seconds) {
  const { clip, side } = holder;
  const joined = joinsClips(holder);
  const picked = pickedTransitions().some((h) => h.clip === clip && h.side === side);
  const tab = make('div', `tl-trans ${end}${joined ? ' cross' : ''}${picked ? ' picked' : ''}`);
  tab.style.width = `${xOf(seconds)}px`;
  tab.style.setProperty('--whole', `${xOf(clip[side])}px`);
  tab.hidden = seconds < 1e-6;
  const grip = make('div', 'tl-trans-grip');
  grip.dataset.clip = clip.id;
  grip.dataset.side = side;
  grip.title = `${transitionName(holder)} · ${clip[side].toFixed(2)} s\nClick to adjust · drag an edge to change its length`;
  // One name for both parts: on the later clip, unless all of it is on the earlier one.
  if (!joined || end === 'in' || shareBefore(clip) === 1) grip.append(make('span', '', transitionName(holder)));
  tab.append(grip);
  return tab;
}
