'use strict';
// Every effect Oberon Pro has, gathered from effects/. To add one, describe it
// in the file for its group: its name, its controls, and either `passes`
// (shaders, see glsl.js) or, for sound, code in the engine (see engine-steps.js). The library, the
// controls, keyframes, the preview and the export all follow from that.
//
//   kind     'video' or 'audio'; 'layer' for what a clip made in the app is (shapes/made.js)
//   demo     values that make the library's thumbnail show what it does
//   demoOn   an effect the thumbnail puts underneath first: [type, values]
//   cuts     cuts the picture: to a shape (layers.js), or with its passes. Shows even with
//            effects turned off in the preview
//   reframes shows another part of the picture (reframe/camera.js). Shows even with effects off too
//   frame    which controls hold its place and size, for the frame on the picture (shapes/frame.js)
//   single   a clip only ever needs one
//   early    goes before the clip's other effects, as it works on the picture as it was shot
//   whole    can't be softened or kept to one part of the frame
//   steadies moves the picture against the camera's shaking (steady/steadied.js)
//   needsMedia  for clips from a file, not text or shapes
//   needsVideo  for videos only
//   setUp    what to open once it is on a clip: (clip, effect id)
//   picksWhat, followedHint   for a subject picked on the picture (subject/picking.js): what
//            to click, like 'to keep', and what to say once followed
//   followed what else to do once it is: (clip, effect id, reel, the clip it was picked on)
//   follow   does the following instead, given `picking`, and closes it with closePicking()
//   words    more words to find it by
//   delay    for sound: how many samples late it comes out, if it has to hear ahead
//   places   for sound the engine runs: it goes by where in the recording the sound is from
//   lists    for the same: controls that hold a list, as Float64Arrays by name
//   tune     for sound: control values for a clip, from what was heard in it (tune.js)
//            (sound effects get their group and order from sound-groups.js)
//   face     what its main controls are drawn as: 'wheels', 'curves' or 'picked' (see color/),
//            'subject', 'stick', 'steady' or 'reframe'; controls marked onFace have no row of their own
//   table    for shaders: a table made from its values and the media time, read with
//            tableAt() (glsl.js)
//   values   for shaders: more values than its controls, from those and the media time
//   added    keyframes it comes with: { control: [[seconds, value], …] }
//   filters, points   for filters: what they are and what can be dragged on their curve

// The controls that each kind of area has.
const PLACED = ['areaX', 'areaY', 'areaW', 'areaH', 'areaTurn', 'areaSoft', 'areaFlip'];
const AREA_CONTROLS = {
  oval: PLACED,
  box: PLACED,
  side: PLACED.filter((key) => key !== 'areaW' && key !== 'areaH'),
  drawn: ['areaPath', 'areaSoft', 'areaFlip'],
};
// Every shader effect can be softened, or kept to one part of the frame.
const AREA_PARAMS = [
  num('mix', 'Blend', 100, [0, 100], '%'),
  pick('area', 'Where', 'all', [
    ['all', 'Whole picture'],
    ['oval', 'Inside an oval'],
    ['box', 'Inside a box'],
    ['side', 'One side'],
    ['drawn', 'A drawn shape'],
  ]),
  loops('areaPath', 'Shape'),
  num('areaX', 'Area across', 50, [0, 100], '%', { soft: true }),
  num('areaY', 'Area down', 50, [0, 100], '%', { soft: true }),
  num('areaW', 'Area width', 40, [1, 150], '%'),
  num('areaH', 'Area height', 55, [1, 150], '%'),
  num('areaTurn', 'Area angle', 0, [-180, 180], '°'),
  num('areaSoft', 'Soft edge', 30, [0, 100], '%'),
  pick('areaFlip', 'Affects', 'in', [
    ['in', 'The area'],
    ['out', 'Everything else'],
  ]),
].map((p) => ({
  ...p,
  extra: true,
  shown: (now) => p.key === 'mix' || p.key === 'area' || AREA_CONTROLS[now.area]?.includes(p.key),
}));

const SOUND_EFFECTS = [
  ...SOUND_RESCUE_EFFECTS,
  ...SOUND_REPAIR_EFFECTS,
  ...SOUND_LEVEL_EFFECTS,
  ...SOUND_TONE_EFFECTS,
  ...SOUND_VOICE_EFFECTS,
  ...SOUND_SPACE_EFFECTS,
  ...SOUND_MOTION_EFFECTS,
  ...SOUND_RHYTHM_EFFECTS,
  ...SOUND_ORIGINAL_EFFECTS,
]
  .map((e) => ({ ...e, group: SOUND_PLACE.get(e.type).group }))
  .sort((a, b) => SOUND_PLACE.get(a.type).i - SOUND_PLACE.get(b.type).i);

const EFFECTS = [
  SHAPE_LAYER,
  TEXT_LAYER,
  ...FRAME_EFFECTS,
  CUTOUT_EFFECT,
  ISOLATE_EFFECT,
  STEADY_EFFECT,
  REFRAME_EFFECT,
  COVER_EFFECT,
  ...BACKDROP_EFFECTS,
  ...COLOR_EFFECTS,
  ...GRADE_EFFECTS,
  ...SECONDARY_EFFECTS,
  ...GRADIENT_EFFECTS,
  ...BLUR_EFFECTS,
  ...DISTORT_EFFECTS,
  ...TILE_EFFECTS,
  ...TEXTURE_EFFECTS,
  ...DRAWN_EFFECTS,
  ...ORIGINAL_EFFECTS,
  ...SOUND_EFFECTS,
].map((e) => (e.passes && !e.whole ? { ...e, params: [...e.params, ...AREA_PARAMS] } : e));
const EFFECT_BY_TYPE = new Map(EFFECTS.map((e) => [e.type, e]));
const effectParam = (type, key) => EFFECT_BY_TYPE.get(type).params.find((p) => p.key === key);
