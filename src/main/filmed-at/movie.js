'use strict';
// The place in MP4 and MOV files. Such a file is boxes in boxes: 4 bytes of length, 4
// letters, and what is in it. The place can be in a box of its own, in a list of names
// and values, or in a track that has it for every second.
const { wipeText } = require('./text');

const TOP = ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot'];
const HOLDERS = ['moov', 'trak', 'udta', 'mdia', 'minf', 'stbl'];
const PLACES = ['\xa9xyz', 'loci', 'GPMF']; // the last is GoPro's
const PLACE_NAME = /location|gps|latitude|longitude|\.xyz/i;
// Kinds of track with no place in them. In text there can be one: drones write it there.
const HARMLESS = ['vide', 'soun', 'tmcd', 'clcp', 'auxv', 'hint'];
const TEXTS = ['text', 'sbtl', 'subt'];
const MOST = 512 * 1024 * 1024; // bytes of the list of what is in the file

const isMovie = (head) => TOP.includes(head.toString('latin1', 4, 8));

// The boxes one after another between `at` and `end`, as { type, at, from, to }: where the
// box starts, and where what is in it does and ends.
function* boxes(read, at, end) {
  while (at + 8 <= end) {
    const head = read(at, 16);
    let size = head.readUInt32BE(0);
    let from = at + 8;
    if (size === 1) {
      size = Number(head.readBigUInt64BE(8));
      from += 8;
    } else if (size === 0) size = end - at;
    if (size < from - at || at + size > end) return; // not a box: some end their lists with zeros
    yield { type: head.toString('latin1', 4, 8), at, from, to: at + size };
    at += size;
  }
}
const inside = (b, from, to) => [...boxes((at, n) => pad(b.subarray(at, at + n), n), from, to)];
const pad = (part, n) => (part.length < n ? Buffer.concat([part, Buffer.alloc(n - part.length)]) : part);

// The box is still there, as one that everything skips.
function wipeBox(b, box) {
  b.write('free', box.at + 4, 'latin1');
  b.fill(0, box.from, box.to);
}

// A list of names (keys) and one of values (ilst), which go by the place of the name.
function wipeNamed(b, meta) {
  // In MOV files the boxes start right away, in MP4 files after four more bytes.
  const start = b.toString('latin1', meta.from + 4, meta.from + 8) === 'hdlr' ? meta.from : meta.from + 4;
  const parts = inside(b, start, meta.to);
  const keys = parts.find((x) => x.type === 'keys');
  const values = parts.find((x) => x.type === 'ilst');
  if (values) wipeIn(b, values);
  if (!keys || !values) return;
  const names = inside(b, keys.from + 8, keys.to).map((k) => b.toString('latin1', k.from, k.to));
  for (const value of inside(b, values.from, values.to)) {
    const name = names[b.readUInt32BE(value.at + 4) - 1];
    if (name && PLACE_NAME.test(name)) wipeBox(b, value);
  }
}

function wipeIn(b, holder) {
  for (const box of inside(b, holder.from, holder.to)) {
    if (PLACES.includes(box.type)) wipeBox(b, box);
    else if (box.type === 'meta') wipeNamed(b, box);
    else if (box.type === 'XMP_' || box.type === 'uuid') wipeText(b.subarray(box.from, box.to));
    else if (HOLDERS.includes(box.type)) wipeIn(b, box);
  }
}

// ---------- Tracks ----------

const find = (b, box, ...way) =>
  way.reduce((at, type) => at && inside(b, at.from, at.to).find((x) => x.type === type), box);

// Where the pieces of a track are in a file of `size` bytes: [{ at, bytes }].
function piecesOf(b, trak, size) {
  const table = find(b, trak, 'mdia', 'minf', 'stbl');
  const sizes = find(b, table, 'stsz');
  const chunks = find(b, table, 'stsc');
  const near = find(b, table, 'stco');
  const starts = near || find(b, table, 'co64');
  if (!sizes || !chunks || !starts) throw new Error('This track has no list of its pieces');
  const same = b.readUInt32BE(sizes.from + 4);
  const count = b.readUInt32BE(sizes.from + 8);
  const sizeOf = (i) => same || b.readUInt32BE(sizes.from + 12 + 4 * i);
  const startOf = (i) =>
    near ? b.readUInt32BE(starts.from + 8 + 4 * i) : Number(b.readBigUInt64BE(starts.from + 8 + 8 * i));
  // Each entry: the first chunk it is about (from 1), and how many pieces are in each.
  const entries = b.readUInt32BE(chunks.from + 4);
  const entry = (i, field) => b.readUInt32BE(chunks.from + 8 + 12 * i + 4 * field);
  const pieces = [];
  const chunkCount = b.readUInt32BE(starts.from + 4);
  for (let chunk = 0, i = 0, e = 0; chunk < chunkCount && i < count; chunk++) {
    while (e + 1 < entries && entry(e + 1, 0) <= chunk + 1) e++;
    let at = startOf(chunk);
    for (let n = entry(e, 1); n > 0 && i < count; n--, i++) {
      const bytes = sizeOf(i);
      if (at + bytes > size) throw new Error('This track goes on after the end of the file');
      pieces.push({ at, bytes });
      at += bytes;
    }
  }
  return pieces;
}

function tellsPlace(kind, b, trak, file) {
  if (HARMLESS.includes(kind)) return false;
  const about = find(b, trak, 'mdia', 'minf', 'stbl', 'stsd');
  // iPhones say what is in such a track: faces, for one, or the place.
  if (about && b.toString('latin1', about.from + 12, about.from + 16) === 'mebx')
    return PLACE_NAME.test(b.toString('latin1', about.from, about.to));
  if (!TEXTS.includes(kind)) return true;
  return piecesOf(b, trak, file.size).some((p) => PLACE_NAME.test(file.read(p.at, p.bytes).toString('latin1')));
}

function wipeTracks(b, moov, file) {
  for (const trak of inside(b, moov.from, moov.to).filter((x) => x.type === 'trak')) {
    const about = find(b, trak, 'mdia', 'hdlr');
    const kind = about && b.toString('latin1', about.from + 8, about.from + 12);
    if (!about || !tellsPlace(kind, b, trak, file)) continue;
    for (const { at, bytes } of piecesOf(b, trak, file.size)) file.write(at, Buffer.alloc(bytes));
  }
}

// `file`: { size, read(at, bytes), write(at, buffer) }.
function wipeMovie(file) {
  const top = [...boxes((at, n) => pad(file.read(at, n), n), 0, file.size)];
  const list = top.filter((box) => ['moov', 'meta', 'uuid', 'udta'].includes(box.type));
  for (const box of list) {
    if (box.to - box.at > MOST) throw new Error('The list of what is in this file is too long');
    const b = file.read(box.at, box.to - box.at);
    const whole = { type: 'file', at: 0, from: 0, to: b.length };
    if (box.type === 'moov') wipeTracks(b, inside(b, 0, b.length)[0], file);
    wipeIn(b, whole);
    if (box.type === 'meta') wipeText(b);
    file.write(box.at, b);
  }
}

module.exports = { isMovie, wipeMovie };
