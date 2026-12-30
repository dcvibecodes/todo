'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const sqlite3 = require('sqlite3');

const ROOT = path.join(__dirname, '..');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=',
  'base64'
);
const PDF = [
  '%PDF-1.4',
  '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
  '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
  '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj',
  'trailer << /Root 1 0 R /Size 4 >>',
  '%%EOF',
].join('\n');

let child;
let tmpDir;
let base;
let cookie = '';
let csrf = '';
let output = '';
let docFolder;
let docId;
let imageId;
let pdfId;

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

async function upload(pathname, files, fields = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  for (const [name, bytes, type] of files) form.append('files', new Blob([bytes], { type }), name);
  return request(pathname, { method: 'POST', csrf: true, body: form });
}

function openDb(file) {
  return new Promise((resolve, reject) => {
    const database = new sqlite3.Database(file, (err) => (err ? reject(err) : resolve(database)));
  });
}

function dbExec(database, sql, params = []) {
  return new Promise((resolve, reject) => {
    database.run(sql, params, function onRun(err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function dbClose(database) {
  return new Promise((resolve, reject) => database.close((err) => (err ? reject(err) : resolve())));
}

test('existing attachment tables are migrated without losing rows', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'todo-docs-migration-test-'));
  const database = await openDb(path.join(dir, 'todo.db'));
  try {
    await dbExec(database, `CREATE TABLE attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant TEXT NOT NULL,
      owner_type TEXT NOT NULL CHECK (owner_type IN ('reminder', 'note', 'doc')),
      owner_id INTEGER,
      folder_id INTEGER REFERENCES lists(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime TEXT NOT NULL DEFAULT 'application/octet-stream',
      size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`);
    await dbExec(database, `INSERT INTO attachments (id, tenant, owner_type, owner_id, name, stored_name, mime, size, created_at)
      VALUES (7, 'notes', 'note', 3, 'keep.txt', 'keep-stored', 'text/plain', 12, '2026-01-01T00:00:00.000Z')`);
  } finally {
    await dbClose(database);
  }
  const script = `
    const db = require('./db');
    (async () => {
      await db.init();
      const row = await db.get('SELECT * FROM attachments WHERE id = 7');
      const inserted = await db.run("INSERT INTO attachments (tenant, owner_type, owner_id, name, stored_name, mime, size, created_at) VALUES ('docs', 'doc_attachment', 2, 'a.png', 's', 'image/png', 4, '2026-01-01T00:00:00.000Z')");
      console.log(JSON.stringify({ row, inserted }));
      db.db.close();
    })().catch((err) => { console.error(err); process.exit(1); });
  `;
  const result = spawnSync(process.execPath, ['-e', script], {
    cwd: ROOT,
    env: { ...process.env, DATA_DIR: dir },
    encoding: 'utf8',
  });
  await fsp.rm(dir, { recursive: true, force: true });
  assert.equal(result.status, 0, result.stderr);
  const outputJson = JSON.parse(result.stdout.trim().split('\n').pop());
  assert.equal(outputJson.row.name, 'keep.txt');
  assert.equal(outputJson.row.stored_name, 'keep-stored');
  assert.equal(outputJson.row.description, '');
  assert.ok(outputJson.inserted.lastID > 7);
});

test.before(async () => {
  tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'todo-docs-attachments-test-'));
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
  const setup = await request('/api/setup', {
    method: 'POST',
    body: { username: 'tester', password: 'password123', confirm: 'password123' },
  });
  if (!setup.ok) throw new Error(`setup -> ${setup.status}: ${await setup.text()}`);
  csrf = (await json('/api/session')).csrfToken;
  docFolder = await json('/api/lists', { method: 'POST', csrf: true, body: { name: 'Docs', tenant: 'docs' } });
  const created = await upload('/api/docs', [['main.png', PNG, 'image/png']], { folder_id: docFolder.id });
  assert.equal(created.status, 201, await created.clone().text());
  docId = (await created.json()).docs[0].id;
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

test('a Doc accepts PNG and PDF supporting attachments and rejects other files', async () => {
  const created = await upload(`/api/docs/${docId}/attachments`, [
    ['screen.png', PNG, 'image/png'],
    ['report.pdf', PDF, 'application/pdf'],
  ]);
  assert.equal(created.status, 201, await created.clone().text());
  const rows = (await created.json()).attachments;
  assert.equal(rows.length, 2);
  imageId = rows.find((row) => row.name === 'screen.png').id;
  pdfId = rows.find((row) => row.name === 'report.pdf').id;

  const state = await json('/api/state');
  const children = state.attachments.filter((file) => file.owner_type === 'doc_attachment' && file.owner_id === docId);
  assert.deepEqual(children.map((file) => file.name).sort(), ['report.pdf', 'screen.png']);
  assert.equal((await request(`/api/files/${imageId}`)).status, 200);
  assert.equal((await request(`/api/files/${imageId}/preview`)).status, 200);

  const rejected = await upload(`/api/docs/${docId}/attachments`, [['notes.txt', 'hello', 'text/plain']]);
  assert.equal(rejected.status, 400);
  assert.match((await rejected.json()).error, /Only images and PDFs/);

  const storage = await json('/api/storage');
  assert.ok(storage.largest.some((file) => file.name === 'screen.png' && file.folder_name === 'Docs'));
  const backup = await json('/api/export');
  assert.equal(backup.attachments.filter((file) => file.owner_type === 'doc_attachment' && file.owner_id === docId).length, 2);
});

test('removing a supporting attachment is immediate and updates the parent state', async () => {
  const removed = await request(`/api/attachments/${pdfId}`, { method: 'DELETE', csrf: true });
  assert.equal(removed.status, 200);
  const state = await json('/api/state');
  assert.equal(state.attachments.filter((file) => file.owner_type === 'doc_attachment' && file.owner_id === docId).length, 1);
  assert.equal((await request(`/api/files/${pdfId}`)).status, 404);
});

test('bulk deleting Docs moves their supporting attachments to Trash too', async () => {
  const createdDoc = await upload('/api/docs', [['bulk.png', PNG, 'image/png']], { folder_id: docFolder.id });
  assert.equal(createdDoc.status, 201);
  const bulkDocId = (await createdDoc.json()).docs[0].id;
  const child = await upload(`/api/docs/${bulkDocId}/attachments`, [['child.png', PNG, 'image/png']]);
  assert.equal(child.status, 201);
  const childId = (await child.json()).attachments[0].id;
  await json('/api/bulk/delete', { method: 'POST', csrf: true, body: { type: 'docs', ids: [bulkDocId] } });
  let state = await json('/api/state');
  assert.equal(state.attachments.some((file) => file.id === childId), false);
  assert.equal((await request(`/api/files/${childId}`)).status, 404);
  await json(`/api/trash/docs/${bulkDocId}/restore`, { method: 'POST', csrf: true, body: {} });
  state = await json('/api/state');
  assert.equal(state.attachments.some((file) => file.id === childId), true);
  await json(`/api/docs/${bulkDocId}`, { method: 'DELETE', csrf: true });
  await json(`/api/trash/docs/${bulkDocId}`, { method: 'DELETE', csrf: true, body: {} });
});

test('supporting attachments follow the Doc through Trash, restore and permanent deletion', async () => {
  const trashed = await json(`/api/docs/${docId}`, { method: 'DELETE', csrf: true });
  assert.equal(trashed.trashed, true);
  let state = await json('/api/state');
  assert.equal(state.attachments.some((file) => file.owner_type === 'doc_attachment' && file.owner_id === docId), false);
  const trash = await json('/api/trash');
  const item = trash.items.find((row) => row.type === 'docs' && row.id === docId);
  assert.ok(item);
  assert.equal(item.attachment_count, 1);

  await json(`/api/trash/docs/${docId}/restore`, { method: 'POST', csrf: true, body: {} });
  state = await json('/api/state');
  assert.equal(state.attachments.filter((file) => file.owner_type === 'doc_attachment' && file.owner_id === docId).length, 1);
  assert.equal((await request(`/api/files/${imageId}`)).status, 200);

  await json(`/api/docs/${docId}`, { method: 'DELETE', csrf: true });
  assert.equal((await request(`/api/files/${imageId}`)).status, 404);
  await json(`/api/trash/docs/${docId}`, { method: 'DELETE', csrf: true, body: {} });
  assert.equal((await request(`/api/files/${imageId}`)).status, 404);
  state = await json('/api/state');
  assert.equal(state.docs.some((doc) => doc.id === docId), false);
});
