'use strict';
// The place in photos: JPEG, PNG and WebP. The camera's notes (EXIF) are a list that
// names another list with the place; a description as text (XMP) can have it too.
const zlib = require('zlib');
const { isMovie, wipeMovie } = require('./movie');
const { wipeText } = require('./text');

const PNG = '\x89PNG';
const XMP = ['http://ns.adobe.com/x', '<x:xmpmeta'];
const GPS_LIST = 0x8825;
const BYTES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]; // of each kind of value

const starts = (b, text, at = 0) => b.toString('latin1', at, at + text.length) === text;
const isWebp = (b) => starts(b, 'RIFF') && starts(b, 'WEBP', 8);
const isPicture = (head) => starts(head, '\xff\xd8') || starts(head, PNG) || isWebp(head);

// Wipes the list with the place in a camera's notes, which start with "II" or "MM" for
// the order of their bytes. True if there was one.
function wipeNotes(b) {
  const little = starts(b, 'II*\0');
  if (!little && !starts(b, 'MM\0*')) return false;
  const two = (at) => (little ? b.readUInt16LE(at) : b.readUInt16BE(at));
  const four = (at) => (little ? b.readUInt32LE(at) : b.readUInt32BE(at));
  const entries = (list) => Array.from({ length: two(list) }, (_, i) => list + 2 + 12 * i);
  const found = entries(four(4)).find((at) => two(at) === GPS_LIST);
  if (!found) return false;
  const list = four(found + 8);
  for (const at of entries(list)) {
    const bytes = (BYTES[two(at + 2)] || 1) * four(at + 4);
    if (bytes > 4) b.fill(0, four(at + 8), Math.min(b.length, four(at + 8) + bytes));
  }
  b.fill(0, list, list + 2 + 12 * two(list));
  return true;
}

// Everywhere in `b` where `text` is.
function* placesOf(b, text) {
  for (let at = b.indexOf(text, 0, 'latin1'); at >= 0; at = b.indexOf(text, at + 1, 'latin1')) yield at;
}

// A JPEG can have more pictures behind it, each with its own notes, and some phones put a
// short video there.
function wipeJpeg(b) {
  let any = false;
  for (const at of placesOf(b, 'Exif\0\0')) any = wipeNotes(b.subarray(at + 6)) || any;
  for (const start of XMP)
    for (const at of placesOf(b, start)) {
      const end = b.indexOf('</x:xmpmeta>', at, 'latin1');
      any = wipeText(b.subarray(at, end < 0 ? Math.min(b.length, at + 65536) : end)) || any;
    }
  for (const at of placesOf(b, 'ftyp')) {
    const rest = b.subarray(at - 4);
    if (at < 4 || !isMovie(rest)) continue;
    wipeMovie({
      size: rest.length,
      read: (from, bytes) => Buffer.from(rest.subarray(from, from + bytes)),
      write: (from, part) => part.copy(rest, from),
    });
    any = true;
  }
  return any;
}

const wipePart = (type, part) => {
  if (/^exif$/i.test(type)) return wipeNotes(starts(part, 'Exif\0\0') ? part.subarray(6) : part);
  return /^(XMP |iTXt)$/.test(type) && wipeText(part);
};

// Both are parts one after another, with a type and a length.
function wipeWebp(b) {
  let any = false;
  for (let at = 12; at + 8 <= b.length;) {
    const bytes = b.readUInt32LE(at + 4);
    any = wipePart(b.toString('latin1', at, at + 4), b.subarray(at + 8, at + 8 + bytes)) || any;
    at += 8 + bytes + (bytes % 2);
  }
  return any;
}

function wipePng(b) {
  let any = false;
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 8 + b.readUInt32BE(at);
    if (wipePart(b.toString('latin1', at + 4, at + 8), b.subarray(at + 8, end))) {
      b.writeUInt32BE(zlib.crc32(b.subarray(at + 4, end)), end);
      any = true;
    }
    at = end + 4;
  }
  return any;
}

// Wipes it in the bytes of a photo; true if there was any.
function wipePicture(b) {
  if (starts(b, PNG)) return wipePng(b);
  return isWebp(b) ? wipeWebp(b) : wipeJpeg(b);
}

module.exports = { isPicture, wipePicture };
