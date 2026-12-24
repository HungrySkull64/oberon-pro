'use strict';
// Cameras and screens: finding them, opening them, and turning their pictures into a
// film on disk. film.js says which moment each picture belongs to. They are only open
// while the recording bar is (inputs.js).

const FILM_TROUBLE = {
  camera: {
    NotFoundError: 'No camera found. Plug one in and pick it again',
    NotAllowedError: 'The camera is blocked. Allow it for desktop apps in your computer’s privacy settings',
    NotReadableError: 'Another app is using the camera. Close it there and pick it again',
  },
  screen: {
    NotAllowedError: 'The screen can’t be recorded. Allow it in your computer’s privacy settings',
  },
};
// Only the one that was picked is ever turned on, never another in its place.
FILM_TROUBLE.camera.OverconstrainedError = FILM_TROUBLE.camera.NotFoundError;
const filmTrouble = (kind, e) => FILM_TROUBLE[kind][e.name] || `The ${kind} did not start: ${errorText(e)}`;

const FILM_CODECS = ['avc1.640034', 'avc1.4D0034', 'avc1.42E034']; // H.264, the best first
const BITS_A_PIXEL = 0.25; // plenty: it is edited and exported again
const CATCH_UP = 5000; // ms, the longest wait for late pictures
const QUIET = 300;
const MOST_WAITING = 30; // pictures; a computer too slow for more gets repeated ones

async function openCameraStream(id) {
  if (!(await ob.film.allowed())) throw new DOMException('', 'NotAllowedError');
  const video = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
  return navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: id }, ...video } });
}

async function openScreenStream(id) {
  await ob.film.pickScreen(id);
  const video = { width: { max: 2560 }, height: { max: 1440 }, frameRate: { ideal: 30, max: 30 } };
  return navigator.mediaDevices.getDisplayMedia({ video });
}

// Opens a camera or a screen, and is done once its first picture is there: { stream,
// size, fps, film(), close() }. onLost: it was unplugged, or the system took it away.
async function openFilmSource(kind, id, onLost) {
  await audioOut(); // whose clock everything goes by
  const stream = await (kind === 'screen' ? openScreenStream(id) : openCameraStream(id));
  const [track] = stream.getVideoTracks();
  const pictures = watchPictures(track);
  track.onended = onLost;
  const close = () => {
    track.onended = null;
    track.stop();
    pictures.close();
  };
  try {
    await pictures.first;
  } catch (e) {
    close();
    throw e;
  }
  const { displayWidth: w, displayHeight: h } = pictures.last();
  const fps = Math.max(1, Math.min(60, Math.round(track.getSettings().frameRate || 30)));
  return { stream, size: { w, h }, fps, film: (onTrouble) => startFilm(kind, pictures, fps, onTrouble), close };
}

// Follows a track's pictures. The newest is kept, for a screen on which nothing moves.
function watchPictures(track) {
  const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
  const clock = filmClock();
  let last = null;
  let closed = false;
  let taken = 0; // when the newest was, and when it got here
  let came = 0;
  const watched = { onPicture: null, last: () => last, caughtUp };
  // Waits for the pictures up to `at`: on a busy computer they come late. When none have
  // come for a moment, nothing on the screen moves.
  async function caughtUp(at) {
    const most = performance.now() + CATCH_UP;
    while (!closed && taken < at && performance.now() < Math.min(came + QUIET, most)) await pause(10);
  }
  async function read(got, failed) {
    for (;;) {
      const { value, done } = await reader.read();
      if (done || closed) {
        value?.close();
        failed(new Error('it gives no picture'));
        return;
      }
      came = performance.now();
      const at = clock(value.timestamp, came, audioCtx.currentTime);
      taken = at;
      const before = last;
      last = value;
      watched.onPicture?.(value, at, before);
      before?.close();
      got();
    }
  }
  watched.first = new Promise((got, failed) => {
    read(got, failed).catch(failed);
    setTimeout(() => failed(new Error('it gives no picture')), 10000);
  });
  watched.close = () => {
    closed = true;
    reader.cancel().catch(() => {});
    last?.close();
    last = null;
  };
  return watched;
}

async function filmEncoder({ w: width, h: height, fps }, onBytes, onTrouble) {
  const bitrate = Math.round(width * height * fps * BITS_A_PIXEL);
  for (const codec of FILM_CODECS) {
    // 'quality' never leaves a picture out, as 'realtime' may.
    const how = { codec, width, height, bitrate, framerate: fps, latencyMode: 'quality', avc: { format: 'annexb' } };
    if (!(await VideoEncoder.isConfigSupported(how)).supported) continue;
    const output = (chunk) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      onBytes(bytes);
    };
    const encoder = new VideoEncoder({ output, error: onTrouble });
    encoder.configure(how);
    return encoder;
  }
  throw new Error('this computer can’t make H.264 video');
}

// Gets a film ready. begin(at) starts it at an AudioContext time, and end(at) finishes
// the pictures; `file` is what it is written to (preload.js).
async function startFilm(kind, pictures, fps, onTrouble) {
  const last = pictures.last();
  const even = (n) => Math.max(2, n - (n % 2));
  const size = { w: even(last.displayWidth), h: even(last.displayHeight), fps };
  const file = await ob.film.start(kind, size);
  let trouble = null;
  const fail = (e) => {
    if (!trouble) onTrouble(e);
    trouble = e;
  };
  const onBytes = (bytes) => {
    try {
      if (!trouble) file.write(bytes);
    } catch (e) {
      fail(e); // the disk is full, for one
    }
  };
  const encoder = await filmEncoder(size, onBytes, fail).catch(async (e) => {
    await file.discard();
    throw e;
  });
  const slots = filmSlots(fps);
  let start = 0;
  let until = Infinity;
  let count = 0;
  const put = (picture, times) => {
    for (; times > 0 && encoder.state === 'configured'; times--) {
      const p = new VideoFrame(picture, { timestamp: Math.round((count * 1e6) / fps) });
      // One to start from every second, so that any place is quick to get at.
      encoder.encode(p, { keyFrame: count % fps === 0 });
      p.close();
      count++;
    }
  };
  return {
    file,
    begin(at) {
      start = at;
      pictures.onPicture = (picture, taken, before) => {
        if (taken < start || taken > until || encoder.encodeQueueSize > MOST_WAITING) return;
        const { again, use } = slots.add(taken - start);
        put(before || picture, again);
        if (use) put(picture, 1);
      };
    },
    async end(at) {
      until = at;
      await pictures.caughtUp(at);
      pictures.onPicture = null;
      if (pictures.last()) put(pictures.last(), slots.end(at - start));
      if (encoder.state === 'configured') await encoder.flush().catch(fail);
      if (encoder.state !== 'closed') encoder.close();
    },
    stop() {
      pictures.onPicture = null;
      if (encoder.state !== 'closed') encoder.close();
    },
  };
}

// The cameras there are: { id: name }.
async function cameraNames() {
  const all = await navigator.mediaDevices.enumerateDevices();
  const cameras = all.filter((d) => d.kind === 'videoinput');
  return Object.fromEntries(cameras.map((d, i) => [d.deviceId, d.label || `Camera ${i + 1}`]));
}

// The screens there are, the same way.
async function screenNames() {
  const all = await ob.film.screens();
  return Object.fromEntries(all.map(({ id }, i) => [id, all.length > 1 ? `Screen ${i + 1}` : 'Whole screen']));
}
