'use strict';
// Opening an .srt file: what it says becomes captions on the timeline, to correct and
// style like any other. The file is read in srt.js.

const CAPTION_FILE_MOST = 2e6; // bytes; a whole film's take about a tenth of that

async function openCaptionFile() {
  const files = await askForFiles({ accept: '.srt' });
  if (!files) return;
  const [file] = files;
  if (file.size > CAPTION_FILE_MOST) {
    setStatusHint(`${file.name} is too large for a captions file`);
    return;
  }
  try {
    putCaptionFile(srtCues(captionFileText(new Uint8Array(await file.arrayBuffer()))), file.name);
  } catch (e) {
    setStatusHint(`${file.name} could not be read: ${errorText(e)}`);
  }
}

function putCaptionFile(cues, name) {
  const spans = captionsOfCues(cues);
  if (!spans.length) {
    setStatusHint(`There are no captions in ${name}`);
    return;
  }
  const change = changeLength(lengthOfCaptions(spans), captionClips().find(sharesStyle));
  $('cap-length').value = captionHow.length;
  const n = putSpans(spans, captionStyle(change), captionsBetween(spans[0].from, spans.at(-1).to));
  setStatusHint(n ? `Opened ${n} captions from ${name}` : NO_CAPTION_TRACK);
}

// The Length setting that comes closest to how these captions are.
function lengthOfCaptions(spans) {
  const most = Math.max(...spans.map((s) => s.words.length));
  return Object.keys(CAPTION_LENGTHS).find((key) => most <= CAPTION_LENGTHS[key].most) || 'two';
}
