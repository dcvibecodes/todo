'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'public', 'styles.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

test('manual item ordering is removed from the client', () => {
  for (const marker of [
    'manual-order', 'manual_order', 'manualItemDrag', 'sortManual',
    'setManualOrder', 'attachManualOrderControls', 'startManualItemDrag',
  ]) {
    assert.ok(!app.includes(marker), `app.js still contains ${marker}`);
  }
});

test('manual item ordering controls are removed from styles and markup', () => {
  for (const marker of ['.manual-order-', '.item-drag-ghost', 'body.item-drag-active']) {
    assert.ok(!styles.includes(marker), `styles.css still contains ${marker}`);
  }
  assert.ok(!html.includes('i-grip-dots'));
  assert.ok(!html.includes('i-chevrons'));
});

test('the manual-order endpoint and helpers are removed from the server', () => {
  for (const marker of [
    'manual-order', 'manualTopPosition', 'manualPositionForMove',
    'manualItemIds', 'tokenCanOrderList', 'manualTable',
  ]) {
    assert.ok(!server.includes(marker), `server.js still contains ${marker}`);
  }
});

test('automatic sorting keeps its fields and direction choices', () => {
  assert.match(app, /class: 'sort-menu-section', text: 'Sort by'/);
  assert.match(app, /class: 'sort-menu-section', text: 'Order'/);
  assert.match(app, /\/api\/settings\/sort/);
});
