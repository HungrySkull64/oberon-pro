'use strict';
// Descriptions written as text in a video or photo (XMP, or a
// camera's own XML): the place in them becomes
// spaces, so that the text stays as long as it was.
const PLACE =
  '(?:[\\w-]+:)?(?:\\w*GPS\\w*|Latitude\\w*|Longitude\\w*|City|State|Country\\w*|Location\\w*|Sublocation|ProvinceState)';
const IN_QUOTES = new RegExp(`(\\s${PLACE}\\s*=\\s*)("[^"]*"|'[^']*')`, 'gi');
const BETWEEN = new RegExp(`(<(${PLACE})(?:\\s[^>]*)?>)([\\s\\S]*?)(</\\2>)`, 'gi');

const NAMED = new RegExp(`(\\sname="${PLACE}"\\s+value=)("[^"]*")`, 'gi');
const MOST = 4 * 1024 * 1024; // bytes; a description is far shorter

const blank = (text) => text.replace(/[^<>]+(?![^<]*>)/g, (words) => ' '.repeat(words.length));

// Wipes it in the bytes themselves; true if there was any.
function wipeText(bytes) {
  if (bytes.length > MOST) throw new Error('This description is too long');
  const was = bytes.toString('latin1');
  const inQuotes = (_, name, value) => name + value[0] + ' '.repeat(value.length - 2) + value[0];
  const now = was
    .replace(IN_QUOTES, inQuotes)
    .replace(NAMED, inQuotes)
    .replace(BETWEEN, (_, open, name, inside, close) => open + blank(inside) + close);
  if (now === was) return false;
  bytes.write(now, 'latin1');
  return true;
}

module.exports = { wipeText };
