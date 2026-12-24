'use strict';
// What the start page says about a project you had open before. No page elements here.
const DAY_MS = 86400000;

// "today", "yesterday", "3 days ago", and after a week the date. Counts midnights, not hours.
function dayInWords(then, now) {
  const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(then)) / DAY_MS);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return `on ${new Date(then).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

// `folder` is empty for a project that is in no folder, right on a drive.
const recentWords = ({ saved, folder }, now) => `Saved ${dayInWords(saved, now)}${folder ? ` in ${folder}` : ''}`;
