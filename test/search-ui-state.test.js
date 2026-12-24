'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('search outside-click closes only when the click misses every open overlay', () => {
  assert.match(app, /const overlays = \$\$\('\.search-bar-overlay\.open'\);/);
  assert.match(app, /overlays\.some\(\(overlay\) => overlay\.contains\(event\.target\)\)/);
  assert.match(app, /event\.target\.closest\('\.search-open-btn, \.search-filters'\)/);
});

test('search filter tabs do not count as outside clicks', () => {
  assert.match(app, /class: 'segmented search-filters'/);
  const handler = app.slice(app.indexOf("const overlays = $$('.search-bar-overlay.open')"));
  assert.ok(handler.includes('.search-filters'), 'filter controls are exempt from outside-click close');
  assert.match(handler, /state\.search && event\.target\.closest && event\.target\.closest\('#content'\)/);
});

test('clicking a note search result opens its real Notes folder and highlights it', () => {
  assert.match(app, /noteRow\(note, \{ showFolder: true, searchResult: true \}\)/);
  assert.match(app, /if \(options\.searchResult\) \{/);
  assert.match(app, /pendingInlineFocus = \{ type: 'note', id: note\.id \};/);
  assert.match(app, /go\('notes\/folder\/' \+ note\.folder_id\);/);
});

test('explicit search closing paths are preserved', () => {
  assert.match(app, /\$\('#search-close'\)\.addEventListener\('click', \(\) => closeSearchOverlay\(true, true\)\)/);
  assert.match(app, /\$\('#main-search-close'\)\.addEventListener\('click', \(\) => closeSearchOverlay\(true, true\)\)/);
  assert.match(app, /if \(state\.search \|\| \$\('#main-search-form'\)\.classList\.contains\('open'\)\) return false;/);
  assert.match(app, /closeSearchOverlay\(true, true\);/);
});
