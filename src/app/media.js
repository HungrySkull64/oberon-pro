'use strict';
// The media bin: importing files, reading what they hold, and handing them to
// the Source viewer (click) or the timeline (drag, double-click or E).

const media = [];
let selectedMedia = -1;

function addMedia(paths) {
  for (const p of paths) {
    const kind = kindOf(p);
    if (!kind || media.some((m) => m.path === p)) continue;
    const m = { path: p, name: p.split(/[\\/]/).pop(), kind, info: null, error: null };
    media.push(m);
    wc.probe(p).then((info) => {
      m.info = info;
      renderBin();
      // Waveform for anything with sound; the timeline redraws when it arrives.
      if (info.audio) wc.peaks(p, WAVE_PER_SECOND).then((peaks) => { m.peaks = peaks; renderClips(); }, () => {});
    }, (e) => { m.error = e.message; renderBin(); });
  }
  renderBin();
}

function renderBin() {
  const list = $('bin-list');
  list.replaceChildren();
  media.forEach((m, i) => {
    const li = document.createElement('li');
    const icon = document.createElement('span');
    icon.className = 'kind';
    icon.textContent = { video: '▣', audio: '♪', image: '◩' }[m.kind];
    const meta = document.createElement('span');
    meta.className = 'meta';
    if (m.error) {
      li.classList.add('bad');
      meta.textContent = "can't read";
      li.title = m.error;
    } else {
      li.title = `${m.path}\nClick to preview · drag onto the timeline · double-click to add at the end`;
      if (!m.info) meta.textContent = '…';
      else if (m.kind === 'image') meta.textContent = 'still';
      else if (m.info.duration) meta.textContent = timecode(m.info.duration).slice(3, 8);
    }
    li.append(icon, document.createTextNode(m.name), meta);
    li.classList.toggle('selected', i === selectedMedia);
    li.draggable = !!m.info;
    li.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('application/x-wavecut-media', String(i));
      e.dataTransfer.effectAllowed = 'copy';
    });
    li.addEventListener('click', () => selectMedia(i));
    li.addEventListener('dblclick', () => appendToTimeline(m));
    list.append(li);
  });
  $('bin').classList.toggle('has-media', media.length > 0);
}

function selectMedia(i) {
  selectedMedia = i;
  renderBin();
  const m = media[i];
  if (m.error || !m.info) return;
  try {
    openSource(m);
  } catch (e) {
    m.error = e.message;
    renderBin();
    setStatus(`Could not open ${m.name}: ${e.message}`);
  }
}

async function importMedia() { addMedia(await wc.pickMedia()); }
