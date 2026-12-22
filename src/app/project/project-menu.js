'use strict';
// The project's name in the top bar, with a dot while there is unsaved work, and
// the menu behind it.
function showWork() {
  $('project-name').textContent = work.name;
  $('project-btn').classList.toggle('changed', work.changed);
  $('project-btn').title = work.changed ? 'Not saved yet (Ctrl+S saves)' : work.file || 'New, open and save projects';
  document.title = `${work.changed ? '• ' : ''}${work.name} · WaveCut Pro`;
}

async function projectMenu() {
  $('project-btn').blur(); // so the keys go back to editing
  const recent = (await wc.project.recent()).filter((r) => r.file !== work.file);
  const items = [
    { label: 'New project', keys: 'Ctrl+Alt+N', action: newProject },
    { label: 'Open…', keys: 'Ctrl+O', action: () => openProject() },
    { line: true },
    { label: 'Save', keys: 'Ctrl+S', action: () => saveProject() },
    { label: 'Save as…', keys: 'Ctrl+Shift+S', action: () => saveProject(true) },
    { line: true },
    { label: 'Project settings…', action: openSettings },
    driftwaveSwitch(),
  ];
  if (recent.length) items.push({ line: true }, { heading: 'Recent' });
  for (const r of recent) items.push({ label: r.name, title: r.file, action: () => openProject(r.file) });
  const r = $('project-btn').getBoundingClientRect();
  openMenu(r.left, r.bottom + 4, items);
}

$('project-btn').addEventListener('click', projectMenu);
