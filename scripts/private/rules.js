'use strict';
// What may never be in anything that is published: keys, personal email addresses, and
// folders that say whose computer something was made on. The sums only (no files here):
// check-private.js does the looking. The repository is public, so the rules know what is
// allowed, never what they protect, and a finding never repeats what was found.

// Not in the middle of a longer word: long runs of letters in encoded data hit by chance.
const key = (what, start, rest) => ({ what, find: new RegExp(`(?<![A-Za-z0-9])(?:${start})${rest}`, 'g') });

const KEYS = [
  { what: 'a Claude key', find: /sk-ant-[A-Za-z0-9_-]{20,}/g },
  key('an OpenAI key', 'sk-(?:proj-|svcacct-)?', '[A-Za-z0-9]{20}[A-Za-z0-9_-]{12,}'),
  key('a GitHub key', 'gh[opsur]_', '[A-Za-z0-9]{36}'),
  key('a GitHub key', 'github_pat_', '[A-Za-z0-9_]{40,}'),
  key('an Amazon key', 'A(?:KIA|SIA)', '[A-Z0-9]{16}(?![A-Za-z0-9+/=])'),
  key('a Google key', 'AIza', '[A-Za-z0-9_-]{35}(?![A-Za-z0-9_+/=-])'),
  key('a Slack key', 'xox[abeoprs]-', '[0-9]{6,}-[A-Za-z0-9-]{10,}'),
  key('a Stripe key', '[rs]k_live_', '[A-Za-z0-9]{20,}'),
  key('an npm key', 'npm_', '[A-Za-z0-9]{36}'),
  { what: 'an npm key', find: /(?<![A-Za-z0-9])_(?:authToken|auth|password)[ \t]*=[ \t]*[A-Za-z0-9+=_-]{20,}/g },
  key('a Hugging Face key', 'hf_', '[A-Za-z0-9]{34}'),
  // Any other kind, by what it is called.
  {
    what: 'something called a key or password',
    find: /(?:api_?key|secret|token|passw(?:or)?d)['"]?[ \t]*[:=][ \t]*['"](?=[^'"]*[0-9])[A-Za-z0-9+/=_.-]{20,}['"]/gi,
  },
  // With its contents: programs that read keys have only the first line in them.
  {
    what: 'a private key',
    find: /-----BEGIN [A-Z ]{0,20}PRIVATE KEY(?: BLOCK)?-----(?:\\[nr]|\s)+[A-Za-z0-9+/=:, \r\n-]{40}/g,
  },
];

const EMAIL =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@((?:[A-Za-z0-9-]{1,63}\.){1,4}[A-Za-z]{2,12})(?![A-Za-z0-9-])/g;
// Between the bytes of a picture or a program only these can be told from chance.
const MAIL_PROVIDER =
  /^(?:gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|proton|protonmail|pm|fastmail|zoho|mail)\.[a-z.]{2,6}$/i;
const EMAILS_ALLOWED = [
  /@users\.noreply\.github\.com$/i,
  /^noreply@(?:anthropic|github)\.com$/i,
  /^git@github\.com$/i,
  /@example\.(?:com|net|org)$/i,
];

const HOME =
  /(?<![A-Za-z0-9_.-])(?:[A-Za-z]:[\\/]{1,4}Users[\\/]{1,4}|\/(?:Users|home)\/)([\p{L}\p{N}][\p{L}\p{N}._-]*)/giu;
// The machines that build the app, and people made up in tests.
const HOMES_ALLOWED = new Set(['runner', 'runneradmin', 'public', 'default', 'jo', 'lena', 'lux']);

const FILES =
  /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.netrc|\.git-credentials|id_(?:rsa|ecdsa|ed25519)|[^/]*\.(?:p12|pfx|jks|keystore|ppk))$/i;

// Written by other people, and full of their names on purpose: only keys are looked for.
const OTHER_PEOPLES = [
  /(?:^|\/)(?:licenses|node_modules)\//,
  // Electron, as each system's app has it.
  /(?:^|\/)(?:LICENSES\.chromium\.html|Oberon Pro\.exe|oberon-pro|Electron Framework)$/,
  // FFmpeg: the ready-made one in the Mac app names a folder of whoever built it.
  /(?:^|\/)resources\/ffmpeg\/ffmpeg(?:\.exe)?$/i,
];
const isOtherPeoples = (name) => OTHER_PEOPLES.some((r) => r.test(name));

const matches = (text, find) => [...text.matchAll(find)];

function emailsIn(text, binary) {
  return matches(text, EMAIL).filter(
    ([email, host]) => !EMAILS_ALLOWED.some((r) => r.test(email)) && (!binary || MAIL_PROVIDER.test(host)),
  );
}

const homesIn = (text) => matches(text, HOME).filter(([, who]) => !HOMES_ALLOWED.has(who.toLowerCase()));

// What is wrong with some text, as [{ what, at }]: `at` is where in the text.
// `name` is the file it is from.
function privateThings(text, { name = '', binary = false } = {}) {
  const found = KEYS.flatMap(({ what, find }) => matches(text, find).map((m) => ({ what, at: m.index })));
  if (isOtherPeoples(name)) return found;
  return [
    ...found,
    ...emailsIn(text, binary).map((m) => ({ what: 'a personal email address', at: m.index })),
    ...homesIn(text).map((m) => ({ what: "a folder with somebody's name", at: m.index })),
  ];
}

const isPrivateFile = (name) => FILES.test(name);

module.exports = { privateThings, isPrivateFile, isOtherPeoples };
