'use strict';
// The row at the top of an effect that picks one of its looks: step through them
// with the arrows, or open the list, which can also save the present settings.

// The row for effect e of clip c.
function lookRow(c, e) {
  return lookPicker(e, (look) => {
    changeEffects(
      c,
      c.effects.map((x) => (x.id === e.id ? withLook(x, look) : x)),
    );
  });
}

// put(look) puts one on.
function lookPicker(e, put) {
  const row = make('div', 'fx-looks');
  const now = currentLook(e);
  const name = make('button', 'fx-look', now ? now.name : 'Your settings');
  sayAs(name, `Look: ${name.textContent}`);
  name.title = 'Ready-made settings, and ones you saved';
  name.addEventListener('click', () => {
    const r = name.getBoundingClientRect();
    openMenu(r.left, r.bottom + 2, lookMenu(e, now, put));
  });
  row.append(
    sayAs(
      iconButton('‹', 'The one before', () => put(nextLook(e, -1))),
      'Previous look',
    ),
    name,
    sayAs(
      iconButton('›', 'Try the next one', () => put(nextLook(e, 1))),
      'Next look',
    ),
  );
  return row;
}

function lookMenu(e, now, put) {
  const looks = looksOf(e.type);
  const item = (look) => ({ label: look.name, checked: look === now || sameLook(look, now), action: () => put(look) });
  const own = looks.filter((l) => l.own);
  const save = (name) => {
    ownLooks.put(e.type, name, lookValues(e));
    renderEffects();
    setStatusHint(`Saved "${name}". You'll find it on every ${lookedUp(e.type).name}, in any project`);
  };
  const items = looks.filter((l) => !l.own).map(item);
  if (own.length) items.push({ line: true }, { heading: 'Yours' }, ...own.map(item));
  items.push({ line: true }, { input: 'Save these settings as…', action: save });
  if (now && now.own) {
    items.push({
      label: `Forget "${now.name}"`,
      action: () => {
        ownLooks.put(e.type, now.name, null);
        renderEffects();
      },
    });
  }
  return items;
}

const sameLook = (a, b) => !!a && !!b && a.name === b.name && a.own === b.own;
