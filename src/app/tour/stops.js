'use strict';
// The stops of the tour: where things are and what they do, in a few plain words.
// No page elements here. `panels` are brought forward and pointed at, `ids` are
// single buttons and bars.
const TOUR_STOPS = [
  {
    panels: ['media'],
    title: 'Media',
    text: 'Everything you bring in is kept here. Drag in videos, photos and music, or press Import at the top.',
  },
  {
    panels: ['timeline'],
    title: 'Timeline',
    text: 'Your video comes together here. Drag clips onto it and put them in order, from left to right. A picture higher up covers the ones below it.',
  },
  {
    panels: ['viewer'],
    title: 'Preview',
    text: 'Watch your video here. Press Space to play it, and again to stop.',
  },
  {
    ids: ['tl-bar'],
    title: 'Tools',
    text: 'Cut clips, add text, shapes and captions, or record yourself. Rest the mouse on a button to see what it does.',
  },
  {
    panels: ['effects', 'fx'],
    title: 'Effects and Adjust',
    text: 'Drag an effect or a transition onto a clip. To change a clip, click it and use Adjust: its size, its place, how loud it is and more.',
  },
  {
    ids: ['color-btn', 'sound-btn'],
    title: 'Color and Sound',
    text: 'When you want to go deeper, each of these opens a space of its own. Your edit stays just as it is.',
  },
  {
    ids: ['project-btn'],
    title: 'Your project',
    text: 'Click its name to save it, to open another one, or to make the text bigger. A dot beside it means there is something to save.',
  },
  {
    ids: ['do-export'],
    title: 'Export',
    text: 'When you are happy with your video, press Export. It makes a file you can watch and share anywhere.',
  },
];
