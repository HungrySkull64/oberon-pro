'use strict';
// While a drop-down list is open, its keys are its own: the arrows pick an option
// and Escape closes the list, not the window it is in. The page draws the lists
// (styles/dropdown.css), so without this the shortcuts would get those keys too.
// Loaded before every other script that listens for keys.
const listIsOpen = () => !!document.querySelector('select:open');

window.addEventListener(
  'keydown',
  (e) => {
    if (listIsOpen()) e.stopImmediatePropagation();
  },
  true,
);
