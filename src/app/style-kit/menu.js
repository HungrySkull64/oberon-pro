'use strict';
// The style kits behind the project's name: click one to use it, or keep this edit's style
// as one. And the kit's colors, beside every color in Adjust.

// A kit in small: its letters, and its first colors.
function kitPicture(kit) {
  const box = make('span', 'kit-picture');
  box.setAttribute('aria-hidden', true);
  const letters = make('span', 'kit-letters', 'Aa');
  const { params } = kit.text || kit.captions || { params: {} };
  const { font: family = 'inherit', weight = '700', lean = 'normal', tone = '#ffffff', back, backTone } = params;
  Object.assign(letters.style, { fontFamily: `"${family}"`, fontWeight: weight, fontStyle: lean, color: tone });
  if (back) letters.style.background = backTone;
  const dots = kit.colors.slice(0, 3).map((color) => {
    const dot = make('i');
    dot.style.background = color;
    return dot;
  });
  box.append(letters, ...dots);
  return box;
}

function kitsMenu() {
  const kits = kitShelf.read();
  const now = project.kit?.name;
  const item = (kit) => ({
    ...{ label: kit.name, checked: kit.name === now, picture: kitPicture(kit) },
    title: 'Puts its fonts, colors, captions and color look on this edit. Undo takes them off',
    action: () => applyKit(kit),
  });
  const items = [
    { heading: kits.length ? 'Style kits' : 'Keep your fonts, colors, captions and color look together' },
    ...kits.map(item),
    { line: true },
    { input: 'Keep this style as…', action: keepKit },
  ];
  if (kits.some((k) => k.name === now))
    items.push({
      label: `Update "${now}"`,
      title: 'Keeps the style of this edit in its place',
      action: () => keepKit(now),
    });
  if (kits.length) items.push({ label: 'Forget a kit…', action: forgetKitMenu });
  openUnderProject(items);
}

function forgetKitMenu() {
  const item = ({ name }) => ({
    label: name,
    action: () => {
      kitShelf.forget(name);
      setStatusHint(`Forgot "${name}". Projects that use it stay as they are`);
    },
  });
  openUnderProject([{ heading: 'Which one should go?' }, ...kitShelf.read().map(item)]);
}

// The colors of the project's kit, to click beside a color control.
function kitColors(p, put) {
  const colors = project.kit?.colors || [];
  if (!colors.length) return [];
  const row = make('span', 'kit-colors');
  row.append(
    ...colors.map((color) => {
      const b = sayAs(make('button', 'kit-color'), `${p.label}: ${color}`);
      b.title = `${color}, from "${project.kit.name}"`;
      b.style.background = color;
      b.addEventListener('click', () => put(color));
      return b;
    }),
  );
  return [row];
}
