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

test('state loads abort after a timeout and the refresh spinner always stops', () => {
  assert.match(app, /const STATE_LOAD_TIMEOUT_MS = 60000;/);
  assert.match(app, /if \(stateLoadController\) stateLoadController\.abort\(\);/);
  assert.match(app, /const controller = new AbortController\(\);/);
  assert.match(app, /setTimeout\(\(\) => controller\.abort\(\), STATE_LOAD_TIMEOUT_MS\)/);
  assert.match(app, /api\('\/api\/state', \{ signal: controller\.signal \}\)/);
  assert.match(app, /if \(err && err\.name === 'AbortError'\) \{\s*if \(seq !== stateLoadSeq\) return false;\s*throw new Error\('The connection timed out or dropped\.'\);/);
  assert.match(app, /clearTimeout\(timer\);/);
  assert.match(app, /if \(options\.signal\) init\.signal = options\.signal;/);
});

test('refresh only renders and reports success when the state load was applied', () => {
  const start = app.indexOf('async function refreshState()');
  const block = app.slice(start, app.indexOf('/* ---------------- Pull to refresh', start));
  assert.match(block, /const applied = await loadState\(\);\s*if \(!applied\) return false;\s*render\(\);\s*toast\('Refreshed'\);/);
});
