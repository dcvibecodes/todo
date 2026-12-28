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

test('clicking a note search result expands it in place like a normal card', () => {
  assert.match(app, /noteRow\(note, \{ showFolder: true \}\)/);
  assert.ok(!app.includes('searchResult: true'), 'search results must not use a navigation special case');
  assert.ok(!app.includes('if (options.searchResult)'), 'noteRow must not branch to folder navigation from search');
  assert.doesNotMatch(app, /pendingInlineFocus = \{ type: 'note', id: note\.id \};/);
  assert.match(app, /if \(!cardTapTogglesNote\(event, row\)\) return;\s*if \(!headerTapAllowed\(event, row\)\) return;\s*toggleNoteForRow\(row\);/);
});

test('changing the search query collapses any expanded result', () => {
  const setSearch = app.slice(app.indexOf('function setSearch(value, source)'));
  assert.match(setSearch, /const queryChanged = nextSearch !== state\.search;/);
  assert.match(setSearch, /if \(Boolean\(state\.search\) !== wasSearching \|\| queryChanged\) \{\s*expandedNoteId = null;/);
});

test('explicit search closing paths are preserved', () => {
  assert.match(app, /\$\('#search-close'\)\.addEventListener\('click', \(\) => closeSearchOverlay\(true, true\)\)/);
  assert.match(app, /\$\('#main-search-close'\)\.addEventListener\('click', \(\) => closeSearchOverlay\(true, true\)\)/);
  assert.match(app, /if \(state\.search \|\| \$\('#main-search-form'\)\.classList\.contains\('open'\)\) return false;/);
  assert.match(app, /closeSearchOverlay\(true, true\);/);
});

test('search overlays slide with an inner transform track, not clip-path', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  for (const id of ['search-form', 'main-search-form']) {
    const form = new RegExp(`<form id="${id}"[\\s\\S]*?</form>`).exec(html)[0];
    assert.match(form, /<div class="search-bar-inner">\s*<input[\s\S]*?<button[\s\S]*?<\/button>\s*<\/div>/, `${id} keeps input + close X inside the slide track`);
  }
  assert.match(css, /\.search-bar-overlay\s*\{[^}]*overflow:\s*hidden;[^}]*pointer-events:\s*none;[^}]*\}/s);
  assert.match(css, /\.search-bar-inner\s*\{[^}]*transform:\s*translateX\(100%\);[^}]*opacity:\s*0;[^}]*transition:\s*transform 0\.22s cubic-bezier\(0\.22, 1, 0\.36, 1\), opacity 0\.16s ease;/s);
  assert.match(css, /\.search-bar-overlay\.open \.search-bar-inner\s*\{[^}]*transform:\s*translateX\(0\);[^}]*opacity:\s*1;/s);
  assert.match(css, /\.search-bar-overlay \.search-bar-inner \{ grid-template-columns: minmax\(0, 1fr\) 44px; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.search-bar-inner \{ transition: none; \} \}/);
  assert.doesNotMatch(css, /\.search-bar-overlay\s*\{[^}]*clip-path/s);
});
