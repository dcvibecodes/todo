'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');

test('the contextual table menu is an in-app popover with all row/column actions', () => {
  assert.match(html, /id="table-menu" class="table-menu"[^>]*role="menu"/);
  for (const label of ['Row above', 'Row below', 'Column left', 'Column right', 'This row', 'This column', 'Auto-fit columns']) {
    assert.ok(app.includes(`'${label}'`) || app.includes(`"${label}"`), `missing table menu action: ${label}`);
  }
  assert.match(app, /Confirm delete table\?/);
  for (const action of ['row-above', 'row-below', 'column-left', 'column-right', 'select-row', 'select-column', 'delete-row', 'delete-column', 'delete-table', 'auto-fit']) {
    assert.ok(app.includes(`'${action}'`), `missing table action: ${action}`);
  }
  assert.match(css, /\.table-menu\s*\{[^}]*position:\s*fixed/);
  assert.match(css, /\.table-menu\.is-confirming|\.table-menu-item\.is-confirming/);
});

test('table selection is highlighted and delete actions use a two-step confirm', () => {
  assert.match(app, /Confirm delete table\?/);
  assert.match(app, /Confirm \$\{action\.replace\('-', ' '\)\}\?/);
  assert.match(css, /\.note-table \.table-selected-cell/);
  assert.match(app, /tableSelectionPayload/);
  assert.match(app, /event\.clipboardData\.setData\('text\/html', html\)/);
  assert.match(app, /event\.clipboardData\.setData\('text\/plain', plain\)/);
});

test('column resize handles persist numeric widths through sanitizing and auto-fit resets them', () => {
  assert.match(app, /handle\.className = 'col-resize-handle'/);
  assert.match(app, /ensureTableFixedWidths/);
  assert.match(app, /startTableColumnResize/);
  assert.match(app, /resizeTableColumnBy/);
  assert.match(app, /tableStoredWidths/);
  assert.match(app, /col style="width: \$\{width\}px"/);
  assert.match(app, /classList\.contains\('col-resize-handle'\)\) return ''/);
  assert.match(app, /autoFitTable/);
  assert.match(css, /\.note-table\.note-table-fixed\s*\{[^}]*table-layout:\s*fixed/);
  assert.match(css, /\.col-resize-handle\s*\{[^}]*touch-action:\s*none/);
  assert.match(css, /\.col-resize-handle::after/);
});

test('merged-cell tables keep selection but disable structural row/column changes', () => {
  assert.match(app, /tableHasMergedCells/);
  assert.match(app, /Merged cells can’t be changed here/);
  assert.match(app, /label: 'Row above', disabled: merged/);
  assert.match(app, /label: 'Column right', disabled: merged/);
  assert.match(app, /label: 'This row'/);
  assert.match(app, /label: 'Table', danger: true/);
});
