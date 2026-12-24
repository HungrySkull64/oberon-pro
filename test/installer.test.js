'use strict';
// What the install wizard is built from (scripts/installer/). The wizard itself
// is used on the Windows build machine, by test/app/install-wizard.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { appFiles } = require('../scripts/installer/app-files');
const { licenseText } = require('../scripts/installer/license-text');
const fileType = require('../src/main/file-type');

test('the license page is the whole license, without Markdown', () => {
  const text = licenseText();
  assert.match(text, /Copyright \(c\) 2026 HungrySkullMedia/);
  assert.match(text, /You may not sublicense|NO OTHER RIGHTS/);
  assert.match(text, /Changes and New Works License/);
  assert.match(text, /you may earn money from doing so\.  ?Examples are paid work for clients/);
  assert.doesNotMatch(text, /\*\*|\]\(#|<https?:|^#/m);
});

test('removing the app names its files one by one, never its whole folder', () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'app-'));
  fs.mkdirSync(path.join(app, 'resources'));
  fs.writeFileSync(path.join(app, 'resources', 'engine.node'), '');
  fs.writeFileSync(path.join(app, 'A $mall file.txt'), '');
  const script = appFiles(app);
  assert.match(script, /^!define LONGEST_FILE 22$/m); // \resources\engine.node
  const remove = script.slice(script.indexOf('!macro removeAppFiles')).split('\n').slice(1, 3);
  assert.deepStrictEqual(remove, ['  Delete "$INSTDIR\\A $$mall file.txt"', '  RMDir /r "$INSTDIR\\resources"']);
});

test('the wizard and the app agree on how projects are opened', () => {
  const script = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'installer', 'shortcuts.nsh'), 'utf8');
  const defined = (name) => new RegExp(`^!define ${name} "([^"]*)"`, 'm').exec(script)[1];
  const key = defined('PROJECT_KEY').replace('${PROJECT_TYPE}', defined('PROJECT_TYPE'));
  assert.strictEqual(`HKCU\\${key}\\shell\\open\\command`, fileType.COMMAND_KEY);
  const endings = ['PROJECT_ENDING', 'OLD_ENDING'].map((name) => `HKCU\\${defined(name)}`);
  assert.deepStrictEqual(endings, fileType.ENDINGS);
});
