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
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'todo-rich-notes-test-'));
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
  if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true });
});

test('formatted reminder notes keep plain notes and a rich companion through state and export', async () => {
  const state = await json('/api/state');
  const list = state.lists.find((item) => item.tenant === 'reminders');
  const table = '<table class="note-table"><thead><tr><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody><tr><td>1</td><td><strong>2</strong></td></tr></tbody></table>';
  const created = await json('/api/reminders', {
    method: 'POST', csrf: true,
    body: { title: 'Rich table note', list_id: list.id, notes: 'A\tB\n1\t2', notes_html: table },
  });
  const after = await json('/api/state');
  const reminder = after.reminders.find((item) => item.id === created.id);
  assert.equal(reminder.notes, 'A\tB\n1\t2');
  assert.equal(reminder.notes_html, table);

  const exported = await json('/api/export');
  const exportedReminder = exported.reminders.find((item) => item.id === created.id);
  assert.equal(exportedReminder.notes_html, table);

  const csv = await (await request('/api/export/reminders.csv')).text();
  assert.match(csv, /Rich table note/);
  assert.doesNotMatch(csv, /<table/);

  const search = await json('/api/search?q=Rich%20table%20note');
  assert.ok(search.open.some((item) => item.id === created.id));
});

test('plain-only reminder edits clear stale rich HTML', async () => {
  const state = await json('/api/state');
  const list = state.lists.find((item) => item.tenant === 'reminders');
  const created = await json('/api/reminders', {
    method: 'POST', csrf: true,
    body: {
      title: 'Clear rich note',
      list_id: list.id,
      notes: 'plain text',
      notes_html: '<p><strong>plain text</strong></p>',
    },
  });
  await json(`/api/reminders/${created.id}`, {
    method: 'PATCH', csrf: true, body: { notes: 'plain text edited' },
  });
  const after = await json('/api/state');
  const reminder = after.reminders.find((item) => item.id === created.id);
  assert.equal(reminder.notes, 'plain text edited');
  assert.equal(reminder.notes_html, null);
});

test('occurrence-only rich edits and completion snapshots carry notes_html', async () => {
  const state = await json('/api/state');
  const list = state.lists.find((item) => item.tenant === 'reminders');
  const next = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
  const rich = '<p>Series <strong>rich</strong></p>';
  const occurrenceRich = '<p>Occurrence <em>only</em></p>';
  const created = await json('/api/reminders', {
    method: 'POST', csrf: true,
    body: {
      title: 'Rich recurring',
      list_id: list.id,
      due_at: next,
      repeat_rule: { type: 'daily', interval: 1 },
      notes: 'Series rich',
      notes_html: rich,
    },
  });
  await json(`/api/reminders/${created.id}`, {
    method: 'PATCH', csrf: true,
    body: { scope: 'occurrence', notes: 'Occurrence only', notes_html: occurrenceRich },
  });
  let after = await json('/api/state');
  let reminder = after.reminders.find((item) => item.id === created.id);
  assert.equal(reminder.notes, 'Occurrence only');
  assert.equal(reminder.notes_html, occurrenceRich);

  const exported = await json('/api/export');
  const exception = exported.occurrences.find((item) => item.reminder_id === created.id && item.status === 'exception');
  assert.equal(exception.notes_html, occurrenceRich);

  await json(`/api/reminders/${created.id}`, {
    method: 'PATCH', csrf: true, body: { completed: true },
  });
  after = await json('/api/state');
  reminder = after.reminders.find((item) => item.id === created.id);
  assert.equal(reminder.notes, 'Series rich');
  assert.equal(reminder.notes_html, rich);
  const snapshotExport = await json('/api/export');
  const completed = snapshotExport.occurrences.find((item) => item.reminder_id === created.id && item.status === 'completed');
  assert.equal(completed.notes_html, occurrenceRich);
});
