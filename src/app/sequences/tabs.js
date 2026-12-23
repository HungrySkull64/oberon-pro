'use strict';
// The tabs above the timeline, one for each open sequence. A project with a single
// sequence shows none.
const sequenceTabs = $('seq-tabs');

const openSequences = () => sequences.filter((s) => s.open || s === stage.now);

function renderSequences() {
  sequenceTabs.hidden = sequences.length < 2;
  const add = make('button', 'tool seq-add', '+');
  add.title = 'New sequence (Ctrl+N)';
  sayAs(add, 'New sequence');
  add.addEventListener('click', () => newSequence());
  const tabs = openSequences();
  sequenceTabs.replaceChildren(...tabs.map((s) => sequenceTab(s, tabs.length > 1)), add);
  sequenceTabs.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function sequenceTab(s, canClose) {
  const tab = make('div', `seq-tab${s === stage.now ? ' active' : ''}`);
  const name = make('button', 'seq-name', s.name);
  if (s === stage.now) name.setAttribute('aria-current', true);
  name.title = 'Click to open · double-click to rename · right-click for more';
  name.addEventListener('click', () => showSequence(s));
  name.addEventListener('dblclick', () => typeSequenceName(s));
  tab.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openMenu(
      e.clientX,
      e.clientY,
      sequenceMenu(s, () => typeSequenceName(s)),
    );
  });
  tab.append(name);
  if (canClose) {
    const close = make('button', 'seq-close', '✕');
    sayAs(close, `Close ${s.name}`);
    close.title = 'Close this tab. The sequence stays in Media';
    close.addEventListener('click', () => closeSequence(s));
    tab.append(close);
  }
  return tab;
}

// `rename`: lets the name be typed where the menu was opened.
const sequenceMenu = (s, rename) => [
  { label: 'Rename', action: rename },
  { label: 'Duplicate', action: () => duplicateSequence(s) },
  { label: 'Delete', action: () => deleteSequence(s) },
];

function typeSequenceName(s) {
  // Looked up now: the first click of a double-click may have drawn the tabs again.
  const tab = sequenceTabs.children[openSequences().indexOf(s)];
  const box = make('input', 'seq-rename');
  box.value = s.name;
  box.maxLength = 40;
  sayAs(box, 'Name of the sequence');
  tab.querySelector('.seq-name').replaceWith(box);
  box.focus();
  box.select();
  let done = false;
  const finish = (keep) => {
    if (done) return;
    done = true;
    renameSequence(s, (keep && box.value.trim()) || s.name);
  };
  box.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here isn't a shortcut
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  box.addEventListener('blur', () => finish(true));
}
