'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('failed first state load shows a retry error instead of the empty fresh-start view', () => {
  assert.match(app, /if \(state\.authenticated\) showLoadError\(err\);/);
  assert.match(app, /function showLoadError\(err\)/);
  assert.match(app, /Could not load Workspace/);
  assert.match(app, /text: 'Try again'/);
  const bootCatch = app.slice(app.indexOf('async function boot()'), app.indexOf('function hideUsernameGate()'));
  assert.doesNotMatch(bootCatch, /if \(state\.authenticated\) render\(\);/);
});

test('the misleading reminders-only folder prompt is removed', () => {
  assert.ok(!app.includes('Create a folder to start adding items'));
});

test('resume state refreshes are throttled to avoid overlapping heavy downloads', () => {
  assert.match(app, /let lastResumeRefreshAt = 0;/);
  assert.match(app, /now - lastResumeRefreshAt < 20000/);
  assert.match(app, /lastResumeRefreshAt = Date\.now\(\);/);
});
