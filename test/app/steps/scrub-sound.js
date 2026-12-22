'use strict';
/* global hasSound, scrubSound */
// Hearing the sound while the playhead is dragged, and turning that off.

// Drags the playhead to and fro until `heard` places were heard, or for `moves` moves.
// Says how many it was.
async function dragAndListen({ page, placeOn }, heard, moves) {
  const clip = await page.evaluate(() => {
    const body = document.getElementById('tl-body');
    body.scrollTop = 0; // the ruler in view
    body.dispatchEvent(new Event('scroll')); // and pinned there now, not a frame later
    const { tl } = window.__wavecut;
    const c = tl.clips.find((x) => hasSound(x) && x.out - x.in > 1);
    document.getElementById('tl-scroll').scrollLeft = c.start * tl.zoom - 200;
    return { track: c.track, from: c.start, to: c.start + Math.min(2, c.out - c.in) };
  });
  const ruler = await page.locator('#tl-ruler').boundingBox();
  const move = async (k) => {
    const { x } = await placeOn([clip.track, clip.from + (0.1 + 0.8 * k) * (clip.to - clip.from)]);
    await page.mouse.move(x, ruler.y + 5);
  };
  await move(0);
  await page.mouse.down();
  const places = new Set();
  for (let i = 0; i < moves && places.size < heard; i++) {
    await move(Math.abs(((i / 20) % 2) - 1));
    const t = await page.evaluate(() => scrubSound.heard);
    if (t !== null) places.add(t);
  }
  await page.mouse.up();
  return places.size;
}

module.exports = [
  [
    'hear the sound while dragging the playhead, or not',
    async (user) => {
      if ((await dragAndListen(user, 5, 400)) < 5) throw new Error('nothing was heard');
      await user.key('Shift+s');
      await user.page.evaluate(() => {
        scrubSound.heard = null;
      });
      if (await dragAndListen(user, 1, 30)) throw new Error('it was heard while turned off');
      await user.click('#t-scrub-sound');
      await user.key('Home');
    },
  ],
];
