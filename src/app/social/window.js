'use strict';
// The Social clip window: pick clips, a style, a few words and a song, see it move, and
// put it on the timeline as a sequence of its own. What it makes is worked out in
// choices.js and lay-out.js.

const isSocialOpen = () => !$('social').hidden;

// `from`: the clips to start with; else those picked in Media, else all of them.
function openSocial(from = [...bin.picked]) {
  if (isSocialOpen()) return;
  activeMode().pause();
  readSocialHow();
  const wanted = from.filter((m) => !isFolder(m) && canBeSocial(m));
  social.picked = wanted.length > 1 || (from.length === 1 && wanted.length) ? wanted : media.filter(canBeSocial);
  const songs = media.filter(isSong);
  const [picked] = from.filter((m) => songs.includes(m));
  if (picked || !songs.includes(social.song)) social.song = picked || (songs.length === 1 ? songs[0] : null);
  $('social').hidden = false;
  blockBehind($('social'), true);
  $('so-words').value = social.text;
  renderSocialChoices();
  refreshSocial();
  $('so-words').focus();
}

function closeSocial() {
  document.activeElement?.blur(); // or the next key would still be typed into it
  $('social').hidden = true;
  blockBehind($('social'), false);
  stopSocialShow();
  stopWords();
}

const isSong = (m) => m.kind === 'audio' && !!m.info && !m.missing;

// ---------- What it shows ----------

function showSocialMade() {
  const { made, picked, job } = social;
  showSocial(made?.sequence || null);
  showSocialPlaying();
  $('so-stage').classList.toggle('empty', !made);
  $('so-empty').textContent = picked.length ? 'These clips are too short to use' : 'Pick the clips to use';
  showSocialJob();
  $('so-note').textContent = made ? socialNote(made) : '';
  $('so-go').disabled = !!job || !made;
  drawSocialCards();
}

function showSocialJob(share) {
  const { job } = social;
  $('so-doing').hidden = !job;
  $('so-doing').textContent = job ? `${job.says}${share ? ` · ${Math.floor(share * 100)}%` : '…'}` : '';
}

function socialNote({ shots, left, song, noTalk }) {
  const many = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;
  const parts = [`${Math.round(shots[shots.length - 1].end)} seconds, ${many(shots.length, 'shot')}`];
  if (song?.bpm && !isTalkSocial()) parts.push(`cut to the beat (${tempoText(Math.round(song.bpm))})`);
  else if (song && !isTalkSocial()) parts.push('the song has no steady beat to cut to');
  const more = [];
  if (noTalk) more.push('No talking was heard, so it shows the best moments.');
  if (left) more.push(`${many(left, 'clip')} left out: too short, or no room.`);
  return `${parts.join(', ')}. ${more.join(' ')}`;
}

function renderSocialChoices() {
  const { how } = social;
  renderSocialClips();
  $('so-styles').replaceChildren(...Object.entries(SOCIAL_STYLES).map(([key, style]) => styleCard(key, style)));
  const lengths = { ...SOCIAL_LENGTHS };
  if (how.way !== 'talk') delete lengths.all;
  // Numbers would come first in an object anyway, in this order.
  fillSelect('so-length', lengths, how.length);
  fillSelect('so-shape', SOCIAL_SHAPES, how.shape);
  for (const [way, { title }] of Object.entries(SOCIAL_WAYS)) {
    showPressed($(`so-${way}`), way === how.way);
    $(`so-${way}`).title = title;
  }
  renderSocialSongs();
}

function renderSocialSongs() {
  const songs = media.filter(isSong);
  const options = [new Option('No music', ''), ...songs.map((m, i) => new Option(m.name, i))];
  $('so-song').replaceChildren(...options, new Option('Add a song…', 'add'));
  $('so-song').value = social.song ? songs.indexOf(social.song) : '';
}

// Every clip in Media; those to use have their place in the order.
function renderSocialClips() {
  const all = media.filter(canBeSocial);
  const add = make('button', 'so-add', '+');
  sayAs(add, 'Add clips');
  add.title = 'Add clips from your computer';
  add.addEventListener('click', addSocialClips);
  $('so-clips').replaceChildren(...all.map(socialClip), add);
}

function socialClip(m) {
  const at = social.picked.indexOf(m);
  const b = make('button', 'so-clip');
  const picture = sized(96, 60);
  if (m.thumb) coverWith(picture, m.thumb);
  b.append(picture, make('span', 'so-place', at < 0 ? '' : at + 1));
  showPressed(b, at >= 0);
  sayAs(b, at < 0 ? m.name : `${m.name}, number ${at + 1}`);
  b.title = `${m.name}\nClick to ${at < 0 ? 'use it, after the others' : 'leave it out'}`;
  b.addEventListener('click', () => {
    social.picked = at < 0 ? [...social.picked, m] : social.picked.filter((x) => x !== m);
    const place = [...$('so-clips').children].indexOf(b);
    renderSocialClips();
    $('so-clips').children[place].focus();
    refreshSocial();
  });
  return b;
}

function coverWith(canvas, picture) {
  const k = Math.max(canvas.width / picture.width, canvas.height / picture.height);
  const [w, h] = [picture.width * k, picture.height * k];
  canvas.getContext('2d').drawImage(picture, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
}

function styleCard(key, { name, about }) {
  const b = make('button', 'so-style');
  b.dataset.style = key;
  b.title = about;
  b.append(make('canvas'), make('span', '', name));
  showPressed(b, key === social.how.style);
  b.addEventListener('click', () => {
    keepSocialHow({ style: key });
    for (const card of $('so-styles').children) showPressed(card, card === b);
    socialShow.at = 0;
    refreshSocial();
  });
  return b;
}

// Each style on the user's own clips and words.
const drawSocialCards = newestWins(async () => {
  for (const card of $('so-styles').children) {
    if (!isSocialOpen() || !social.picked.length) return;
    const style = SOCIAL_STYLES[card.dataset.style];
    const lines = socialLines();
    const made = buildSocial(style, lines.length ? lines : [style.name]);
    if (!made) return;
    await drawSocial(card.firstChild, made.sequence, Math.min(CARD_AT, socialEnd(made.sequence) / 2), CARD_HIGH);
  }
});

// ---------- Making it ----------

function makeSocial() {
  const { made } = social;
  const empty = sequences.length === 1 && !tl.clips.length && !tl.undo.length ? stage.now : null;
  closeSocial();
  const { settings, tracks, work: edit } = made.sequence;
  const s = addSequence(freeSequenceName('Social clip'), { settings, tracks, work: edit });
  showSequence(s);
  if (empty) deleteSequence(empty);
  revealPanel('viewer');
  // Several shots share an effect (sharedReframes).
  const followed = new Map(tl.clips.map((c) => [findEffect(c, 'reframe')?.id, c]));
  for (const [id, c] of followed) if (id) watchClip(c, id);
  zoomFit();
  programSeek(0);
  setStatusHint(`${s.name} is ready. Press Space to watch it. Everything in it can be changed`);
}

// ---------- Adding files ----------

// Brings files into Media and settles with them once they have been read.
async function mediaFromFiles() {
  const paths = await wc.pickMedia();
  addMedia(paths, importFolder());
  const added = paths.map((p) => media.find((m) => m.path === p)).filter(Boolean);
  while (added.some((m) => !m.info && !m.error)) await pause(50);
  return added;
}

async function addSocialClips() {
  const added = (await mediaFromFiles()).filter((m) => canBeSocial(m) && !social.picked.includes(m));
  if (!isSocialOpen()) return;
  if (added.length) social.picked = [...social.picked, ...added];
  renderSocialChoices();
  refreshSocial();
}

async function pickSocialSong(value) {
  if (value === 'add') social.song = (await mediaFromFiles()).find(isSong) || social.song;
  else social.song = value === '' ? null : media.filter(isSong)[+value];
  renderSocialSongs();
  refreshSocial();
}

// ---------- Controls ----------

const socialItems = (things) =>
  things.some((m) => !isFolder(m) && canBeSocial(m))
    ? [{ label: 'Make a social clip…', keys: 'Shift+C', action: () => openSocial(things) }]
    : [];

for (const way of Object.keys(SOCIAL_WAYS)) {
  $(`so-${way}`).addEventListener('click', () => {
    keepSocialHow({ way });
    renderSocialChoices();
    refreshSocial();
  });
}
for (const key of ['length', 'shape']) {
  $(`so-${key}`).addEventListener('change', (e) => {
    keepSocialHow({ [key]: e.target.value });
    refreshSocial();
  });
}
$('so-words').addEventListener('input', (e) => {
  social.text = e.target.value;
  refreshSocial();
});
$('so-song').addEventListener('change', (e) => pickSocialSong(e.target.value));
$('so-play').addEventListener('click', toggleSocialShow);
$('so-cancel').addEventListener('click', closeSocial);
$('so-go').addEventListener('click', makeSocial);
$('social-btn').addEventListener('click', () => openSocial());

window.addEventListener(
  'keydown',
  (e) => {
    if (!isSocialOpen()) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') closeSocial();
  },
  true,
);
