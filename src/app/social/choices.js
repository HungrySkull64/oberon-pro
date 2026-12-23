'use strict';
// What was chosen in the New social media clip window, and the sequence that follows from it: the
// clips and the song are looked at and listened to first (glimpses.js, sound/tempo.js,
// touchup/listen.js).

const SOCIAL_KEY = 'social-clip';
const SOCIAL_LENGTHS = { 15: '15 seconds', 30: '30 seconds', 60: '1 minute', all: 'Everything said' };
const SOCIAL_WAYS = {
  moments: { label: 'Best moments', title: 'The best parts of every clip, on the beat if you add a song' },
  talk: { label: 'Someone talking', title: 'What is said, without pauses and slips, with captions. In English' },
};

const social = {
  picked: [], // media, in the order they are shown
  song: null, // media
  text: '',
  how: { style: 'punch', shape: '9:16', length: '15', way: 'moments' },
  made: null, // { sequence, left, shots, noTalk } of the present choices
  job: null, // what is still being found out (nextSocialJob)
};

function readSocialHow() {
  let kept = {};
  try {
    kept = JSON.parse(localStorage.getItem(SOCIAL_KEY)) || {};
  } catch {
    // The usual choices, then.
  }
  const known = { style: SOCIAL_STYLES, shape: SOCIAL_SHAPES, length: SOCIAL_LENGTHS, way: SOCIAL_WAYS };
  for (const [key, all] of Object.entries(known)) if (Object.hasOwn(all, kept[key])) social.how[key] = kept[key];
  checkSocialLength();
}

function keepSocialHow(change) {
  Object.assign(social.how, change);
  checkSocialLength();
  localStorage.setItem(SOCIAL_KEY, JSON.stringify(social.how));
}

function checkSocialLength() {
  if (social.how.length === 'all' && social.how.way !== 'talk') social.how.length = '60';
}

const canBeSocial = (m) => (m.kind === 'video' || m.kind === 'image') && !!m.info?.video && !m.missing;
const isTalkSocial = () => social.how.way === 'talk';

const socialSources = () =>
  social.picked.map((m) => ({
    ...{ length: isStill(m) ? 0 : mediaLength(m), still: isStill(m), seen: glimpsesOf(m) },
    ...{ words: wordsKnown.get(m.path) || null, peaks: m.peaks || [], perSecond: WAVE_PER_SECOND },
  }));

function socialSong(length) {
  const m = social.song;
  if (!m?.info) return null;
  const beat = steadyBeat(m) || { bpm: 120, first: 0 };
  const bars = m.peaks ? barLevels(m.peaks, WAVE_PER_SECOND, beat, [0, mediaLength(m)]) : [];
  return { m, bpm: steadyBeat(m)?.bpm || 0, from: Math.max(0, bestOfSong(bars, length, mediaLength(m))) };
}

// The sequence these choices make in a style, or null if there is nothing to show.
function buildSocial(style, lines) {
  const sources = socialSources();
  const length = social.how.length === 'all' ? Infinity : +social.how.length;
  const heard = isTalkSocial() && sources.some((s) => s.words?.length);
  const sequence = emptySocialClip(social.how.shape);
  return inSequence(sequence, () => {
    const song = socialSong(Number.isFinite(length) ? length : 60);
    const ways = { length: heard ? length : Math.min(length, 60), bpm: song?.bpm };
    const { shots, left } = heard ? cutTalk(sources, ways) : cutMoments(sources, style, ways);
    if (!shots.length) return null;
    const captions = heard ? socialCaptions(shots, sources, style) : [];
    layOutSocial({ shots, media: social.picked, style, lines, captions, song, talk: heard });
    return { sequence, shots, left, song, noTalk: isTalkSocial() && !heard };
  });
}

const socialLines = () =>
  social.text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

// ---------- Looking and listening ----------

const socialTried = new Set(); // names of jobs done, or given up on

// What has to be found out next: { name, says, run(going, progress) }, or undefined.
function nextSocialJob() {
  const { picked, song } = social;
  const unseen = picked.filter((m) => !glimpsesOf(m));
  const jobs = unseen.map((m) => ({
    name: `see ${m.path}`,
    says: `Finding the best parts of ${m.name}`,
    run: (going) => lookThrough(m, going),
  }));
  if (song && !song.beat)
    jobs.push({ name: `beat ${song.path}`, says: 'Finding the beat of the song', run: () => findTempo(song) });
  if (isTalkSocial())
    for (const m of picked.filter((x) => x.info.audio && !wordsKnown.has(x.path)))
      jobs.push({
        name: `hear ${m.path}`,
        says: `Listening to what is said in ${m.name}`,
        run: (going, progress) => wordsOf(m, progress),
      });
  return jobs.find((job) => !socialTried.has(job.name));
}

// Works the clip out from what is known so far.
function rebuildSocial() {
  const { picked, how } = social;
  social.made = picked.length ? buildSocial(SOCIAL_STYLES[how.style], socialLines()) : null;
  social.job = nextSocialJob();
  showSocialMade();
}

const learnForSocial = newestWins(async () => {
  for (let job = nextSocialJob(); job && isSocialOpen(); job = nextSocialJob()) {
    const going = () => isSocialOpen() && nextSocialJob()?.name === job.name;
    try {
      await job.run(going, (share) => going() && showSocialJob(share));
      if (going()) socialTried.add(job.name);
    } catch (e) {
      socialTried.add(job.name);
      setStatus(errorText(e));
    }
    if (isSocialOpen()) rebuildSocial();
  }
});

// Call it after every change: shows it at once, and again whenever more is known.
function refreshSocial() {
  rebuildSocial();
  learnForSocial();
}
