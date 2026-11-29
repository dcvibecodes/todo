'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');

let child;
let tmpDir;
let base;
let cookie = '';
let csrf = '';
let output = '';
let reminderFolder;
let noteFolder;
let docFolder;
let reminderId;
let noteId;
let docId;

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
      if ((await fetch(`${base}/api/health`)).ok) return;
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
  if (body && typeof body !== 'string' && !(body instanceof FormData)) {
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

async function uploadDoc(folderId) {
  const form = new FormData();
  form.append('folder_id', String(folderId));
  form.append('files', new Blob(['highlight test'], { type: 'text/plain' }), 'highlight.txt');
  const response = await request('/api/docs', { method: 'POST', csrf: true, body: form });
  const data = await response.json();
  if (!response.ok) throw new Error(`upload -> ${response.status}: ${JSON.stringify(data)}`);
  return data.docs[0].id;
}

test.before(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'todo-highlight-test-'));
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
  const lists = await json('/api/lists');
  reminderFolder = lists.lists.find((list) => list.tenant === 'reminders');
  noteFolder = await json('/api/lists', { method: 'POST', csrf: true, body: { name: 'Notes', tenant: 'notes' } });
  docFolder = await json('/api/lists', { method: 'POST', csrf: true, body: { name: 'Docs', tenant: 'docs' } });
  reminderId = (await json('/api/reminders', {
    method: 'POST', csrf: true, body: { list_id: reminderFolder.id, title: 'Highlight reminder' },
  })).id;
  noteId = (await json('/api/notes', {
    method: 'POST', csrf: true, body: { folder_id: noteFolder.id, title: 'Highlight note', body: 'Body' },
  })).id;
  docId = await uploadDoc(docFolder.id);
});

test.after(async () => {
  if (child) {
    child.kill('SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 2000);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
  }
  if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true });
});

test('each tenant accepts a highlight and returns it in state and backup', async () => {
  await json(`/api/reminders/${reminderId}`, { method: 'PATCH', csrf: true, body: { highlight: 'yellow' } });
  await json(`/api/notes/${noteId}`, { method: 'PATCH', csrf: true, body: { highlight: 'green' } });
  await json(`/api/docs/${docId}`, { method: 'PATCH', csrf: true, body: { highlight: 'blue' } });
  const state = await json('/api/state');
  assert.equal(state.reminders.find((item) => item.id === reminderId).highlight, 'yellow');
  assert.equal(state.notes.find((item) => item.id === noteId).highlight, 'green');
  assert.equal(state.docs.find((item) => item.id === docId).highlight, 'blue');
  const backup = await json('/api/export');
  assert.equal(backup.reminders.find((item) => item.id === reminderId).highlight, 'yellow');
  assert.equal(backup.notes.find((item) => item.id === noteId).highlight, 'green');
  assert.equal(backup.docs.find((item) => item.id === docId).highlight, 'blue');
});

test('highlight survives moving between folders', async () => {
  const newReminderList = await json('/api/lists', { method: 'POST', csrf: true, body: { name: 'Other', tenant: 'reminders' } });
  const newNoteFolder = await json('/api/lists', { method: 'POST', csrf: true, body: { name: 'Other Notes', tenant: 'notes' } });
  const newDocFolder = await json('/api/lists', { method: 'POST', csrf: true, body: { name: 'Other Docs', tenant: 'docs' } });
  await json(`/api/reminders/${reminderId}`, { method: 'PATCH', csrf: true, body: { list_id: newReminderList.id } });
  await json(`/api/notes/${noteId}`, { method: 'PATCH', csrf: true, body: { folder_id: newNoteFolder.id } });
  await json(`/api/docs/${docId}`, { method: 'PATCH', csrf: true, body: { folder_id: newDocFolder.id } });
  const state = await json('/api/state');
  assert.equal(state.reminders.find((item) => item.id === reminderId).highlight, 'yellow');
  assert.equal(state.notes.find((item) => item.id === noteId).highlight, 'green');
  assert.equal(state.docs.find((item) => item.id === docId).highlight, 'blue');
});

test('null clears a highlight and invalid colors are rejected', async () => {
  await json(`/api/reminders/${reminderId}`, { method: 'PATCH', csrf: true, body: { highlight: null } });
  assert.equal((await json('/api/state')).reminders.find((item) => item.id === reminderId).highlight, null);
  for (const [pathname, body] of [
    [`/api/reminders/${reminderId}`, { highlight: 'pink' }],
    [`/api/notes/${noteId}`, { highlight: 'gray' }],
    [`/api/docs/${docId}`, { highlight: 'teal' }],
  ]) {
    const response = await request(pathname, { method: 'PATCH', csrf: true, body });
    assert.equal(response.status, 400);
  }
});

test('the six palette colors are accepted', async () => {
  for (const color of ['red', 'orange', 'green', 'yellow', 'blue', 'purple']) {
    await json(`/api/reminders/${reminderId}`, { method: 'PATCH', csrf: true, body: { highlight: color } });
    assert.equal((await json('/api/state')).reminders.find((item) => item.id === reminderId).highlight, color);
  }
  await json(`/api/reminders/${reminderId}`, { method: 'PATCH', csrf: true, body: { highlight: null } });
});
