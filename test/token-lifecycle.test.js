'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');

let child;
let tmpDir;
let base;
let cookie = '';
let csrf = '';
let output = '';

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth() {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch { /* not listening yet */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`server did not start\n${output}`);
}

async function request(pathname, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (cookie) headers.cookie = cookie;
  if (options.csrf) headers['x-csrf-token'] = csrf;
  let body = options.body;
  if (body && typeof body !== 'string') {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const response = await fetch(base + pathname, { ...options, headers, body });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return response;
}

async function json(pathname, options = {}) {
  const response = await request(pathname, options);
  const data = await response.json();
  if (!response.ok) throw new Error(`${pathname} -> ${response.status}: ${JSON.stringify(data)}`);
  return data;
}

async function bearer(raw, pathname, options = {}) {
  const headers = { ...(options.headers || {}), authorization: `Bearer ${raw}` };
  let body = options.body;
  if (body && typeof body !== 'string') {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(body);
  }
  return fetch(base + pathname, { ...options, headers, body });
}

test.before(async () => {
  tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'todo-token-lifecycle-test-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DATA_DIR: tmpDir, PORT: String(port), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  await waitForHealth();
  const setup = await request('/api/setup', {
    method: 'POST',
    body: { username: 'tester', password: 'password123', confirm: 'password123' },
  });
  if (!setup.ok) throw new Error(`setup -> ${setup.status}: ${await setup.text()}`);
  csrf = (await json('/api/session')).csrfToken;
});

test.after(async () => {
  if (child) {
    child.kill('SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 2000);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
  }
  if (tmpDir) await fsp.rm(tmpDir, { recursive: true, force: true });
});

test('reminders:delete is opt-in and does not widen existing tokens', async () => {
  const created = await json('/api/tokens', {
    method: 'POST', csrf: true, body: { name: 'legacy-write', profile: 'write', permissions: [] },
  });
  const reminder = await json('/api/reminders', {
    method: 'POST', csrf: true, body: { title: 'Keep until granted' },
  });
  const denied = await bearer(created.token, `/api/reminders/${reminder.id}`, { method: 'DELETE' });
  assert.equal(denied.status, 403);
  assert.notEqual((await bearer(created.token, `/api/reminders/${reminder.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await json('/api/reminders')).reminders.some((item) => item.id === reminder.id), true);

  const upgraded = await json(`/api/tokens/${created.id}/permissions`, {
    method: 'POST', csrf: true, body: { permissions: ['reminders:delete'] },
  });
  assert.deepEqual(upgraded.permissions, ['reminders:delete']);
  const caps = await (await bearer(created.token, '/api/capabilities')).json();
  assert.equal(caps.capabilities.reminders.delete, true);
  const allowed = await bearer(created.token, `/api/reminders/${reminder.id}`, { method: 'DELETE' });
  assert.equal(allowed.status, 200);
  assert.equal((await allowed.json()).deleted, true);
});

test('a new token can be created with reminders delete directly', async () => {
  const created = await json('/api/tokens', {
    method: 'POST', csrf: true,
    body: { name: 'reminder-deleter', profile: 'read', permissions: ['reminders:delete'] },
  });
  assert.deepEqual(created.permissions, ['reminders:delete']);
  const reminder = await json('/api/reminders', {
    method: 'POST', csrf: true, body: { title: 'Delete with read + delete' },
  });
  const allowed = await bearer(created.token, `/api/reminders/${reminder.id}`, { method: 'DELETE' });
  assert.equal(allowed.status, 200);
});

test('permanent delete only removes already-revoked tokens and revoke returns timestamp', async () => {
  const created = await json('/api/tokens', {
    method: 'POST', csrf: true, body: { name: 'lifecycle', profile: 'read', permissions: [] },
  });
  const early = await request(`/api/tokens/${created.id}`, { method: 'DELETE', csrf: true });
  assert.equal(early.status, 409);
  assert.match((await early.json()).error, /Revoke/);

  const bearerDelete = await bearer(created.token, `/api/tokens/${created.id}`, { method: 'DELETE' });
  assert.equal(bearerDelete.status, 403);

  const revoked = await request(`/api/tokens/${created.id}/revoke`, { method: 'POST', csrf: true });
  assert.equal(revoked.status, 200);
  const revokedBody = await revoked.json();
  assert.match(revokedBody.revoked_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal((await bearer(created.token, '/api/reminders')).status, 401);

  const row = (await json('/api/tokens')).tokens.find((item) => item.id === created.id);
  assert.equal(row.revoked_at, revokedBody.revoked_at);

  const deleted = await request(`/api/tokens/${created.id}`, { method: 'DELETE', csrf: true });
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json()).deleted, true);
  assert.equal((await json('/api/tokens')).tokens.some((item) => item.id === created.id), false);
  assert.equal((await request(`/api/tokens/${created.id}`, { method: 'DELETE', csrf: true })).status, 404);
});

test('token UI and update prompt carry the new controls and reload hardening', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8');
  assert.match(html, /id="token-list-revoked"/);
  assert.match(html, /id="token-loading"/);
  assert.doesNotMatch(html, /Reminders tokens cannot delete/);
  assert.match(js, /Allow delete/);
  assert.match(js, /Builds? active|buildActiveTokenRow/);
  assert.match(js, /buildRevokedTokenRow/);
  assert.match(js, /deleteButton\.textContent = 'Deleting…'/);
  assert.match(js, /Revoking…/);
  assert.match(js, /Unsaved changes — use Save at top/);
  assert.match(js, /tokenCache/);
  assert.match(js, /data-update-reload-hint/);
  assert.match(js, /UPDATE_RELOAD_WATCHDOG_MS = 5000/);
  assert.match(js, /resetUpdateReloadState/);
  assert.match(js, /if \(ready\) \{\s*ready\.disabled = true;\s*ready\.textContent = 'Reloading…';/s);
  assert.match(js, /const UPDATE_DISMISS_KEY = 'workspace-update-dismissed-version';/);
  assert.match(js, /const UPDATE_OFFLINE_HINT_HTML =/);
  assert.match(js, /function dismissPrompt\(\) \{[\s\S]*?cancelReloadAttempt\(\);[\s\S]*?writeDismissedVersion\(updateState\.dismissedVersion\);[\s\S]*?updateState\.overlay\.hidden = true;[\s\S]*?updateState\.ready\.hidden = false;/s);
  assert.match(js, /function resetUpdateReloadState\(\) \{[\s\S]*?if \(updateState\.dismissed \|\| \(updateState\.version && updateState\.dismissedVersion === updateState\.version\)\)[\s\S]*?return;[\s\S]*?showPrompt\(/, 'watchdog restores only when not dismissed; no showPrompt call inside reset');
  const resetBlock = /function resetUpdateReloadState\(\) \{([\s\S]*?)\n  \}/.exec(js);
  assert.ok(resetBlock && !/showPrompt\(/.test(resetBlock[1]), 'resetUpdateReloadState never reopens a dismissed modal');
  assert.match(js, /if \(navigator\.onLine === false\)/);
  assert.match(js, /Offline — try again when online/);
  assert.match(js, /_ws_reload/);
  assert.match(sw, /SKIP_WAITING/);
  assert.match(css, /token-loading-line/);
  assert.match(css, /token-access-panel/);
  assert.match(js, /const ROW_COLLAPSE_MS = 220;/);
  assert.match(js, /function collapseRowOut\(row, onFinished\)/);
  assert.match(js, /row\.style\.height = `\$\{height\}px`/);
  assert.match(js, /MOTION_REDUCED\.matches/);
  assert.match(js, /const collapse = collapseRowOut\(row\);/);
  assert.match(js, /await collapse\.done;/);
  assert.match(js, /collapse\.cancel\(\);/);
  assert.match(js, /const collapses = rows\.map\(\(row\) => collapseRowOut\(row\)\);/);
  const trashSnippet = js.slice(js.indexOf("const row = remove.closest('.trash-item');"), js.indexOf("const row = remove.closest('.trash-item');") + 220);
  assert.match(trashSnippet, /collapseRowOut\(row\)/);
  assert.match(js, /const row = button\.closest\('\.storage-file'\);\s*const collapse = collapseRowOut\(row\);/);
  assert.match(css, /\.reminder\.removing,\s*\.token-row\.removing,\s*\.trash-item\.removing,\s*\.storage-file\.removing/);
  assert.match(css, /height 0\.22s ease, opacity 0\.18s ease, border-bottom-width 0\.22s ease/);
});
