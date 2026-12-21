'use strict';
// Opening clips and the media bin.
// ---------- Opening clips ----------

async function openClip(m) {
  pause();
  T.clip = null;
  $('scrub').classList.add('disabled');
  if (m.kind === 'image') {
    $('still').src = fileUrl(m.path);
    viewerMode('image');
    $('clip-info').textContent = m.name;
    return;
  }
  const info = m.info || (m.info = await wc.probe(m.path));
  const v = info.video;
  const fpsValue = v ? v.fpsNum / v.fpsDen : 30;
  const size = v ? previewSize(v.width, v.height) : { w: 2, h: 2 };
  canvas.width = size.w;
  canvas.height = size.h;
  const player = wc.createPlayer({
    path: m.path,
    width: size.w,
    height: size.h,
    fpsNum: v ? v.fpsNum : 30,
    fpsDen: v ? v.fpsDen : 1,
    hasVideo: !!v,
    hasAudio: !!info.audio,
  });
  T.clip = { info, fps: fpsValue, duration: info.duration || 0, player };
  T.time = 0;
  $('dur').textContent = timecode(T.clip.duration, fpsValue);
  $('scrub').classList.remove('disabled');
  showTime(0);
  if (v) {
    viewerMode('video');
    $('clip-info').textContent = `${v.width}×${v.height} · ${+fpsValue.toFixed(3)} fps · ${v.codec}${info.audio ? ` · ${info.audio.codec} audio` : ''}`;
    showExact(0);
  } else {
    viewerMode('audio-only');
    $('viewer-empty').textContent = 'Audio only';
    $('clip-info').textContent = `${info.audio.codec} · ${info.audio.sampleRate} Hz ${info.audio.channels}`;
  }
}

// ---------- Media bin ----------

function addMedia(paths) {
  for (const p of paths) {
    const kind = kindOf(p);
    if (!kind || media.some((m) => m.path === p)) continue;
    const m = { path: p, name: p.split(/[\\/]/).pop(), kind, info: null, error: null };
    media.push(m);
    if (kind !== 'image') {
      wc.probe(p).then((info) => { m.info = info; renderBin(); }, (e) => { m.error = e.message; renderBin(); });
    }
  }
  renderBin();
}

let selected = -1;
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
    if (m.error) { li.classList.add('bad'); meta.textContent = "can't read"; li.title = m.error; } else {
      li.title = m.path;
      if (m.info && m.info.duration) meta.textContent = timecode(m.info.duration).slice(3, 8);
    }
    li.append(icon, document.createTextNode(m.name), meta);
    li.classList.toggle('selected', i === selected);
    li.addEventListener('click', () => select(i));
    list.append(li);
  });
  $('bin').classList.toggle('has-media', media.length > 0);
}

async function select(i) {
  selected = i;
  renderBin();
  const m = media[i];
  if (m.error) return;
  try {
    await openClip(m);
  } catch (e) {
    m.error = e.message;
    renderBin();
    setStatus(`Could not open ${m.name}: ${e.message}`);
  }
}

async function importMedia() { addMedia(await wc.pickMedia()); }
