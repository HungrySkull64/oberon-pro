'use strict';
// "Every word" in the Touch up window: all that is said, to read, hear and edit. Words
// picked with the mouse or the arrow keys are taken out or put back, and their part of
// the clip with them. What that cuts is worked out in said.js.

// anchor, at: the places in touch.said the picked words lie between, or -1
// drawn: the ids of the words on the page, els: their elements
const wordView = { open: false, anchor: -1, at: -1, drawn: '', els: [], undo: [] };
const UNDO_WORDS = 100; // steps

function startWordView() {
  Object.assign(wordView, { open: false, anchor: -1, at: -1, undo: [] });
}

const pickedPlaces = () => [Math.min(wordView.anchor, wordView.at), Math.max(wordView.anchor, wordView.at)];
const pickedWords = () => (wordView.at < 0 ? [] : touch.said.slice(pickedPlaces()[0], pickedPlaces()[1] + 1));
const allGone = (words) => {
  const gone = goneWords(touch.said, cutsOn());
  return words.length > 0 && words.every((w) => gone.has(w.id));
};

// ---------- What it shows ----------

function showWordView() {
  const { open } = wordView;
  $('tu-views').hidden = !touch.hears;
  $('tu-list').hidden = !touch.hears || open;
  $('tu-by-words').hidden = !touch.hears || !open;
  showPressed($('tu-see-found'), !open);
  showPressed($('tu-see-said'), open);
  if (!touch.hears || !open) return;
  drawWords();
  const gone = goneWords(touch.said, cutsOn());
  touch.said.forEach((w, i) => {
    const el = wordView.els[i];
    const out = gone.has(w.id);
    if (el.classList.contains('gone') === out) return;
    el.classList.toggle('gone', out);
    if (out) el.setAttribute('aria-description', 'taken out');
    else el.removeAttribute('aria-description');
  });
  showPickedWords();
}

// Puts the words on the page, if they aren't there yet.
function drawWords() {
  const { said, stack } = touch;
  const drawn = said.map((w) => w.id).join();
  if (drawn === wordView.drawn && said.length) return;
  Object.assign(wordView, { drawn, anchor: -1, at: -1 });
  wordView.els = said.map((w, i) => {
    const el = make('span', 'tu-word', `${w.text} `);
    el.id = `tu-word-${i}`;
    el.setAttribute('role', 'option');
    el.dataset.at = i;
    return el;
  });
  const paragraphs = paragraphsOf(said).map(([first, next]) => {
    const row = make('div', 'tu-paragraph');
    const who = stack?.podcast ? `${trackLabel(trackById(stack.layers[said[first].who].track))} ` : '';
    const time = clockText(said[first].from - touch.range[0]);
    row.setAttribute('role', 'group');
    sayAs(row, who + time);
    const words = make('p');
    words.append(...wordView.els.slice(first, next));
    const label = make('time', '', time);
    if (who) label.prepend(make('b', '', who));
    row.append(label, words);
    return row;
  });
  const none = touch.words ? 'No words were heard.' : 'The words appear here once it has listened.';
  $('tu-said').replaceChildren(...(said.length ? paragraphs : [make('p', 'tu-no-words', none)]));
}

function showPickedWords() {
  const words = pickedWords();
  const [first, last] = pickedPlaces();
  wordView.els.forEach((el, i) => {
    const on = words.length > 0 && i >= first && i <= last;
    if (on !== (el.getAttribute('aria-selected') === 'true')) el.setAttribute('aria-selected', on);
  });
  if (words.length) $('tu-said').setAttribute('aria-activedescendant', `tu-word-${wordView.at}`);
  else $('tu-said').removeAttribute('aria-activedescendant');
  $('tu-hear').disabled = $('tu-take').disabled = !words.length;
  $('tu-take').textContent = allGone(words) ? 'Put back' : 'Take out';
  $('tu-word-hint').textContent = words.length
    ? 'Delete does the same. Ctrl+Z undoes it.'
    : 'Drag over words, or double-click for a whole sentence.';
}

function pickWords(anchor, at) {
  if (!touch.said.length) return;
  Object.assign(wordView, { anchor, at });
  showPickedWords();
  wordView.els[at].scrollIntoView({ block: 'nearest' });
}

function seeWords(open) {
  stopCut();
  wordView.open = open;
  showWordView();
}

// ---------- Taking out and putting back ----------

// Keeps how it is now, for Ctrl+Z.
function rememberWords() {
  wordView.undo.push({ out: new Set(touch.out), ticked: new Map(touch.ticked) });
  if (wordView.undo.length > UNDO_WORDS) wordView.undo.shift();
}

function undoWords() {
  const before = wordView.undo.pop();
  if (!before) return;
  Object.assign(touch, before);
  planTouchup();
}

function takeOrPutBack() {
  const words = pickedWords();
  if (!words.length) return;
  rememberWords();
  if (allGone(words)) putBack(words);
  else {
    for (const w of words) touch.out.add(w.id);
    planTouchup();
  }
}

// Something found can hold these words too. It is unticked then, and the rest of its
// words are taken out by hand instead. That can uncover another, so it looks again.
function putBack(words) {
  for (const w of words) touch.out.delete(w.id);
  planTouchup();
  const back = new Set(words.map((w) => w.id));
  const holding = () => cutsOn().filter((c) => [...goneWords(touch.said, [c])].some((id) => back.has(id)));
  for (let found = holding(), tries = 0; found.length && tries < 10; found = holding(), tries++) {
    for (const c of found) {
      touch.ticked.set(sameCut(c), false);
      for (const id of goneWords(touch.said, [c])) if (!back.has(id)) touch.out.add(id);
    }
    planTouchup();
  }
}

function hearPicked() {
  if (wordView.at < 0) return;
  const [first, last] = pickedPlaces();
  const [from, to] = spanOfWords(touch.said, first, last + 1, touchSound());
  hearCut(touch.hear, { from, to }, $('tu-hear'), 0);
}

// ---------- Mouse and keys ----------

const wordUnder = (e) => +(e.target.closest?.('.tu-word')?.dataset.at ?? -1);

$('tu-said').addEventListener('pointerdown', (e) => {
  const at = wordUnder(e);
  if (e.button === 0 && at >= 0) pickWords(e.shiftKey && wordView.anchor >= 0 ? wordView.anchor : at, at);
});
$('tu-said').addEventListener('pointermove', (e) => {
  const at = wordUnder(e);
  if (e.buttons === 1 && at >= 0 && wordView.anchor >= 0 && at !== wordView.at) pickWords(wordView.anchor, at);
});
$('tu-said').addEventListener('dblclick', (e) => {
  const at = wordUnder(e);
  if (at >= 0) pickWords(...sentenceAt(touch.said, at));
});
$('tu-see-found').addEventListener('click', () => seeWords(false));
$('tu-see-said').addEventListener('click', () => seeWords(true));
$('tu-take').addEventListener('click', takeOrPutBack);
$('tu-hear').addEventListener('click', hearPicked);

// Where an arrow key goes from here, or undefined for another key.
function wordStep(key) {
  const { at } = wordView;
  const last = touch.said.length - 1;
  const paragraphs = () => paragraphsOf(touch.said).map(([first]) => first);
  const steps = {
    ArrowRight: () => Math.min(last, at + 1),
    ArrowLeft: () => Math.max(0, at - 1),
    ArrowDown: () => paragraphs().find((first) => first > at) ?? last,
    ArrowUp: () => paragraphs().findLast((first) => first < at) ?? 0,
    Home: () => 0,
    End: () => last,
  };
  return steps[key]?.();
}

// A key pressed in the Touch up window.
function wordKey(e) {
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (ctrl && key === 'z') undoWords();
  else if (document.activeElement !== $('tu-said') || !touch.said.length) return;
  else if (ctrl && key === 'a') pickWords(0, touch.said.length - 1);
  else if (key === 'delete' || key === 'backspace') takeOrPutBack();
  else if (key === ' ') hearPicked();
  else {
    const to = wordStep(e.key);
    if (to === undefined) return;
    pickWords(e.shiftKey && wordView.anchor >= 0 ? wordView.anchor : to, to);
  }
  e.preventDefault();
}
