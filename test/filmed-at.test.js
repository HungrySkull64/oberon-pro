'use strict';
// Taking the place out of copies of videos and photos (engine/core/src/filmed_at/).
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { engine } = require('../src/main/engine');
const { ffmpegPath } = require('../src/main/ffmpeg');

const { wipePlace } = engine;
const SPOT = '+52.5200+013.4050/';
const has = (file, text) => fs.readFileSync(file).includes(Buffer.from(text, 'latin1'));
const run = (...args) => execFileSync(ffmpegPath(), ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
const picturesOf = (file) => run('-i', file, '-map', '0:v', '-map', '0:a?', '-f', 'framemd5', '-');
const saidOf = (file) => spawnSync(ffmpegPath(), ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr;

function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oberon-place-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return (name) => path.join(dir, name);
}
const film = ['-f', 'lavfi', '-i', 'testsrc=s=64x64:d=1', '-f', 'lavfi', '-i', 'sine=d=1'];

test('a phone video loses its place, and nothing else', async (t) => {
  const at = folder(t);
  const kinds = {
    'a.mp4': ['-metadata', `location=${SPOT}`],
    'b.mov': ['-metadata', `location=${SPOT}`],
    'c.mov': ['-movflags', 'use_metadata_tags', '-metadata', `com.apple.quicktime.location.ISO6709=${SPOT}`],
    'd.mp4': ['-movflags', '+faststart', '-metadata', `location=${SPOT}`],
  };
  for (const [name, how] of Object.entries(kinds)) {
    const file = at(name);
    run(...film, '-metadata', 'title=Holiday', ...how, file);
    const [pictures, bytes] = [picturesOf(file), fs.statSync(file).size];
    assert.match(saidOf(file), /location.*52\.52/i, `${name} has a place at first`);
    assert.strictEqual(await wipePlace(file), true);
    assert.ok(!has(file, '52.52'), `${name} still says where`);
    assert.strictEqual(picturesOf(file), pictures);
    assert.strictEqual(fs.statSync(file).size, bytes);
    assert.match(saidOf(file), /Holiday/);
    assert.doesNotMatch(saidOf(file), /location/i);
  }
});

test('what a drone writes under its video goes, and other subtitles stay', async (t) => {
  const at = folder(t);
  const line = (n, text) => `${n}\n00:00:00,${n}00 --> 00:00:00,${n + 1}00\n${text}\n\n`;
  const make = async (name, text) => {
    fs.writeFileSync(at('t.srt'), line(1, text) + line(3, 'and more'));
    run(...film, '-i', at('t.srt'), ...['-map', '0', '-map', '1', '-map', '2', '-c:s', 'mov_text'], at(name));
    const pictures = picturesOf(at(name));
    assert.strictEqual(await wipePlace(at(name)), true);
    assert.strictEqual(picturesOf(at(name)), pictures);
  };
  await make('drone.mp4', '[latitude: 52.5200] [longitude: 13.4050]');
  assert.ok(!has(at('drone.mp4'), '52.52'));
  await make('talk.mp4', 'Hello there');
  assert.ok(has(at('talk.mp4'), 'Hello there'));
});

const box = (type, ...parts) => {
  const inside = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(inside.length + 8);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, inside]);
};
const words = (...numbers) => Buffer.concat(numbers.map((n) => (Buffer.isBuffer(n) ? n : be(n))));
const be = (n) => Buffer.from([n >>> 24, n >>> 16, n >>> 8, n]);
const text = (s) => Buffer.from(s, 'latin1');

// A file with one track of `kind` whose three pieces are in two places.
function withTrack(kind, about) {
  const ftyp = box('ftyp', text('isom'), be(0));
  const start = ftyp.length + 8;
  const trak = box(
    'trak',
    box(
      'mdia',
      box('hdlr', words(0, 0, text(kind), 0, 0, 0)),
      box(
        'minf',
        box(
          'stbl',
          box('stsd', words(0, 1), box(about, text('com.apple.quicktime.detected-face'))),
          box('stsc', words(0, 2, 1, 2, 1, 2, 1, 1)),
          box('stsz', words(0, 0, 3, 4, 4, 5)),
          box('stco', words(0, 2, start, start + 12)),
        ),
      ),
    ),
  );
  return Buffer.concat([ftyp, box('mdat', text('AAAABBBBkeepCCCCCkeep')), box('moov', trak)]);
}

test('a track that has the place for every second is wiped, piece by piece', async (t) => {
  const file = folder(t)('gopro.mp4');
  fs.writeFileSync(file, withTrack('meta', 'gpmd'));
  assert.strictEqual(await wipePlace(file), true);
  assert.ok(has(file, `${'\0'.repeat(8)}keep${'\0'.repeat(5)}keep`));
  fs.writeFileSync(file, withTrack('meta', 'mebx'));
  await wipePlace(file);
  assert.ok(has(file, 'AAAABBBBkeepCCCCCkeep'), 'the faces an iPhone saw are no place');
});

// A camera's notes: a list with the kind of camera and where the list with the place is.
const entry = (tag, kind, count, value) =>
  Buffer.concat([Buffer.from([tag >> 8, tag & 255, 0, kind]), be(count), value]);
const NOTES = Buffer.concat([
  ...[text('MM\0*'), be(8)],
  ...[Buffer.from([0, 2]), entry(0x0112, 3, 1, Buffer.from([0, 6, 0, 0])), entry(0x8825, 4, 1, be(38)), be(0)],
  ...[Buffer.from([0, 2]), entry(1, 2, 2, text('N\0\0\0')), entry(2, 5, 3, be(68)), be(0)],
  text('52/1 31/1 12/1 PLACE....'),
]);
const DESCRIPTION =
  '<x:xmpmeta><rdf:Description exif:GPSLatitude="52,31N" dc:title="Sea"><photoshop:City>Berlin</photoshop:City></x:xmpmeta>';

async function checkPhoto(file) {
  const pictures = picturesOf(file);
  assert.strictEqual(await wipePlace(file), true);
  for (const place of ['PLACE', '52,31N', 'Berlin']) assert.ok(!has(file, place), place);
  assert.ok(has(file, 'dc:title="Sea"'));
  assert.ok(has(file, entry(0x0112, 3, 1, Buffer.from([0, 6, 0, 0])).toString('latin1')), 'which way is up stays');
  assert.strictEqual(picturesOf(file), pictures);
}

test('photos lose it from the camera notes and from the description', async (t) => {
  const at = folder(t);
  const picture = (name) => {
    run('-f', 'lavfi', '-i', 'testsrc=s=64x64', '-frames:v', '1', at(name));
    return fs.readFileSync(at(name));
  };
  const jpg = picture('a.jpg');
  const part = (body) => Buffer.concat([Buffer.from([255, 0xe1, 0, body.length + 2]), body]);
  const jpgParts = [part(Buffer.concat([text('Exif\0\0'), NOTES])), part(text(DESCRIPTION))];
  fs.writeFileSync(at('a.jpg'), Buffer.concat([jpg.subarray(0, 2), ...jpgParts, jpg.subarray(2)]));
  await checkPhoto(at('a.jpg'));

  const png = picture('a.png');
  const chunk = (type, body) => {
    const all = box(type, body);
    all.writeUInt32BE(body.length);
    return Buffer.concat([all, be(zlib.crc32(all.subarray(4)))]);
  };
  const pngParts = [chunk('eXIf', NOTES), chunk('iTXt', text(`XML:com.adobe.xmp\0\0\0\0\0${DESCRIPTION}`))];
  fs.writeFileSync(at('a.png'), Buffer.concat([png.subarray(0, 33), ...pngParts, png.subarray(33)]));
  await checkPhoto(at('a.png'));
});

test('a file it can not read is left as it is, and it says so', async (t) => {
  const at = folder(t);
  for (const [name, words, sure] of [
    ['a.mts', 'G'.repeat(400), false],
    ['song.mp3', 'ID3'.repeat(20), true],
    ['tiny.mp4', 'x', true],
  ]) {
    fs.writeFileSync(at(name), words);
    assert.strictEqual(await wipePlace(at(name)), sure, name);
    assert.strictEqual(fs.readFileSync(at(name), 'latin1'), words);
  }
  const broken = withTrack('meta', 'gpmd');
  broken.writeUInt32BE(1e9, broken.indexOf('stco') + 12); // its pieces are past the end
  fs.writeFileSync(at('broken.mp4'), broken);
  await assert.rejects(wipePlace(at('broken.mp4')));
});
