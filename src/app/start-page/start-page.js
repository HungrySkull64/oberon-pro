'use strict';
// The page the app opens on: make a new video, record yourself, or go on with a
// project. It lies over the editor, which is ready behind it with an empty project.
// Later it is in the project menu, with a way back to the edit.
const startPage = { canGoBack: false };

function openStartPage(canGoBack = true) {
  startPage.canGoBack = canGoBack;
  activeMode().pause();
  $('st-back').hidden = !canGoBack;
  $('st-back').textContent = `← Back to ${work.name}`;
  $('start').hidden = false;
  $('start').dataset.stage = 'open';
  blockBehind($('start'), true);
  $('st-new').focus();
  showRecent();
}

function closeStartPage() {
  if ($('start').hidden) return;
  $('start').hidden = true;
  blockBehind($('start'), false);
}

// The page doesn't wait for this: a project on a sleeping drive can take a while to be found.
async function showRecent() {
  const recent = await ob.project.recent().catch(() => []);
  const now = Date.now();
  $('st-none').hidden = recent.length > 0;
  $('st-recent').replaceChildren(
    ...recent.map((r) => {
      const b = make('button', 'st-project');
      b.title = r.file;
      b.append(make('b', '', r.name), make('span', '', recentWords(r, now)));
      b.addEventListener('click', () => openProject(r.file));
      const li = make('li');
      li.append(b);
      return li;
    }),
  );
}

// ---------- What can be picked ----------

// Both close the page once there is a new project (project/save.js), and stay if the
// person would rather keep what is open.
async function startNewVideo() {
  if (await newProject()) offerTour();
}

async function startWithRecording() {
  if (await newProject()) openRecorder(); // the tour is offered when its bar closes
}

$('st-new').addEventListener('click', startNewVideo);
$('st-record').addEventListener('click', startWithRecording);
$('st-open').addEventListener('click', () => openProject());
$('st-back').addEventListener('click', closeStartPage);
$('st-comfort').addEventListener('click', openComfort);

// The shortcuts of the editor behind it rest.
window.addEventListener(
  'keydown',
  (e) => {
    if ($('start').hidden) return;
    e.stopImmediatePropagation();
    const combo = comboOf(e);
    if (combo === 'Escape' && startPage.canGoBack) closeStartPage();
    else if (combo === 'Ctrl+O') openProject();
    else if (combo === 'Ctrl+Alt+N') startNewVideo();
  },
  true,
);

// Clips dropped on the page when the app has just started are the start of a new video.
// Over an edit that is open, it wouldn't be clear where they went.
$('start').addEventListener('drop', (e) => {
  const usable = [...e.dataTransfer.files].some((f) => ob.kindOf(f.name));
  if (startPage.canGoBack || !usable) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  closeStartPage(); // and the drop goes on to the timeline (timeline/file-drop.js)
  offerTour();
});
