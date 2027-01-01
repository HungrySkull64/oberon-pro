'use strict';
// The project's name in the top bar, with a dot while there is unsaved work, and
// the menu behind it.
function showWork() {
  $('project-name').textContent = work.name;
  $('project-btn').classList.toggle('changed', work.changed);
  $('project-btn').title = work.changed ? 'Not saved yet (Ctrl+S saves)' : work.file || 'New, open and save projects';
  document.title = `${work.changed ? '• ' : ''}${work.name} · Oberon Pro`;
}

// Windows only: whether double-clicking a project in a folder opens it here.
function doubleClickItem(on) {
  return {
    label: 'Open projects by double-click',
    checked: on,
    title: 'Tells Windows to open project files with this app. Click again to undo that.',
    action: async () => {
      try {
        await ob.setOpensByDoubleClick(!on);
        setStatusHint(on ? 'Windows no longer opens projects here' : 'Double-click a project in any folder to open it');
      } catch (e) {
        await ob.project.problem("Couldn't change how Windows opens projects", errorText(e));
      }
    },
  };
}

async function projectMenu() {
  $('project-btn').blur(); // so the keys go back to editing
  const recent = (await ob.project.recent()).filter((r) => r.file !== work.file);
  const items = [
    { label: 'Start page', title: 'The page the app opens on', action: () => openStartPage() },
    { label: 'New project', keys: 'Ctrl+Alt+N', action: newProject },
    { label: 'Open…', keys: 'Ctrl+O', action: () => openProject() },
    { line: true },
    { label: 'Save', keys: 'Ctrl+S', action: () => saveProject() },
    { label: 'Save as…', keys: 'Ctrl+Shift+S', action: () => saveProject(true) },
    {
      label: 'Collect into one folder…',
      title: 'Copies the project with all its media, to move or keep safe',
      action: openCollect,
    },
    { line: true },
    { label: 'Project settings…', action: openSettings },
    { label: 'Style kits…', title: 'Your fonts, colors, captions and color look, for any project', action: kitsMenu },
    { label: 'Accessibility…', title: 'Text size and calmer animations', action: openComfort },
    speedCheckItem(),
    driftwaveSwitch(),
  ];
  const doubleClick = await ob.opensByDoubleClick();
  if (doubleClick !== null) items.push(doubleClickItem(doubleClick));
  if (recent.length) items.push({ line: true }, { heading: 'Recent' });
  for (const r of recent) items.push({ label: r.name, title: r.file, action: () => openProject(r.file) });
  openUnderProject(items);
}

function openUnderProject(items) {
  const r = $('project-btn').getBoundingClientRect();
  openMenu(r.left, r.bottom + 4, items);
}

$('project-btn').addEventListener('click', projectMenu);
