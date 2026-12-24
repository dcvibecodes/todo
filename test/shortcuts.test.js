'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const shortcuts = require('../public/shortcuts.js');

test('Workspace shortcuts.js defines search, sheet, workspace keys, escape and editor save', () => {
  const items = shortcuts.groups.flatMap((group) => group.items);
  const byId = Object.fromEntries(items.map((item) => [item.id, item]));
  assert.deepStrictEqual(
    Object.keys(byId).sort(),
    ['density', 'escape', 'new-item', 'refresh', 'save', 'scratchpad', 'search', 'shortcuts'],
  );
  assert.equal(byId.search.match.key, 'k');
  assert.equal(byId.search.match.mod, true);
  assert.equal(byId.search.match.allowInField, true);
  assert.equal(byId.shortcuts.match.key, '?');
  assert.equal(byId['new-item'].match.key, 'n');
  assert.equal(byId.scratchpad.match.key, 's');
  assert.equal(byId.density.match.key, 'c');
  assert.equal(byId.refresh.match.key, 'r');
  assert.equal(byId.escape.match.key, 'Escape');
  assert.equal(byId.escape.match.allowInField, true);
  assert.equal(byId.save.match.context, 'editor');
});

test('Workspace loads shortcuts.js as a versioned asset and includes the hidden sheet', () => {
  const html = read('public/index.html');
  const app = read('public/app.js');
  const css = read('public/styles.css');
  const server = read('server.js');
  const sw = read('public/sw.js');

  assert.ok(html.includes('<script src="/shortcuts.js"></script>'));
  assert.ok(html.includes('id="shortcuts-sheet"'));
  assert.ok(html.includes('id="shortcuts-list"'));
  assert.ok(server.includes("'/shortcuts.js'"));
  assert.ok(sw.includes("'/shortcuts.js'"));
  assert.ok(app.includes('window.WorkspaceShortcuts'));
  assert.ok(app.includes('function shortcutMatches'));
  assert.ok(app.includes('function renderShortcutsSheet'));
  assert.ok(css.includes('.shortcuts-card'));
  assert.ok(css.includes('var(--line)'));
  assert.ok(css.includes('var(--text-2)'));
});
