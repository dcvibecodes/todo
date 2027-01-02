'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');

const ROOT = path.join(__dirname, '..');
const appSource = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const serverSource = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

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

test.before(async () => {
  tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'todo-state-preview-test-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, DATA_DIR: tmpDir, PORT: String(port), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  await waitForHealth();
  await request('/api/setup', {
    method: 'POST',
    body: { username: 'tester', password: 'password123', confirm: 'password123' },
  });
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

test('long note and reminder bodies are previews in state and full on demand', async () => {
  const state = await json('/api/state');
  const notesFolder = state.lists.find((item) => item.tenant === 'notes' && item.is_system);
  const longHtml = `<p>${'Long note body '.repeat(80)}</p>`;
  const createdNote = await json('/api/notes', {
    method: 'POST', csrf: true,
    body: { title: 'Long note', body: longHtml, body_format: 'html', folder_id: notesFolder.id },
  });
  const longPlain = 'Long reminder note '.repeat(60).trim();
  const createdReminder = await json('/api/reminders', {
    method: 'POST', csrf: true,
    body: { title: 'Long reminder', notes: longPlain },
  });
  const shortNote = await json('/api/notes', {
    method: 'POST', csrf: true,
    body: { title: 'Short note', body: '<p>Short</p>', body_format: 'html', folder_id: notesFolder.id },
  });

  const after = await json('/api/state');
  const note = after.notes.find((item) => item.id === createdNote.id);
  assert.equal(note.body_lazy, 1);
  assert.equal(note.body, longHtml.slice(0, 240));
  const short = after.notes.find((item) => item.id === shortNote.id);
  assert.equal(short.body, '<p>Short</p>');
  assert.equal(short.body_lazy, undefined);
  const reminder = after.reminders.find((item) => item.id === createdReminder.id);
  assert.equal(reminder.notes_lazy, 1);
  assert.equal(reminder.notes, longPlain.slice(0, 240));

  const fullNote = await json(`/api/notes/${createdNote.id}`);
  assert.equal(fullNote.note.body, longHtml);
  const fullReminder = await json(`/api/reminders/${createdReminder.id}`);
  assert.equal(fullReminder.reminder.notes, longPlain);
});

test('the client loads full bodies on demand and reuses cached bodies', () => {
  assert.match(serverSource, /const STATE_PREVIEW_CHARS = 240;/);
  assert.match(serverSource, /if \(!req\.token\) compactStateBodies\(reminders, notes\);/);
  assert.match(appSource, /function ensureNoteBody\(note\)/);
  assert.match(appSource, /function ensureReminderBody\(reminder\)/);
  assert.match(appSource, /function applyCachedFullBodies\(\)/);
  assert.match(appSource, /function noteBodyElement\(note\)/);
  assert.match(appSource, /function reminderNoteElement\(reminder\)/);
  const toggle = appSource.slice(appSource.indexOf('function toggleNoteForRow(row)'), appSource.indexOf('function syncNoteExpanders()'));
  assert.match(toggle, /target\.ensure\(\)/);
  const noteEditor = appSource.slice(appSource.indexOf('async function openNoteEditor(id)'), appSource.indexOf('function noteIsDirty()'));
  assert.match(noteEditor, /await ensureNoteBody\(note\)/);
  const editor = appSource.slice(appSource.indexOf('async function openEditor(id)'), appSource.indexOf('/* ---------------- Natural-language quick add'));
  assert.match(editor, /await ensureReminderBody\(reminder\)/);
  assert.match(appSource, /const applied = await loadState\(\);/);
});
