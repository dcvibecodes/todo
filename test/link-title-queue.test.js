'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const sqlite3 = require('sqlite3');

const ROOT = path.join(__dirname, '..');
const appSource = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const serverSource = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

let child;
let tmpDir;
let base;
let cookie = '';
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
  const response = await fetch(base + pathname, { ...options, headers });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return response;
}

function readRow(file, sql, params = []) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(file);
    db.get(sql, params, (err, row) => {
      db.close();
      if (err) reject(err);
      else resolve(row);
    });
  });
}

test.before(async () => {
  tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'todo-link-title-test-'));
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
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'tester', password: 'password123', confirm: 'password123' }),
  });
  if (!setup.ok) throw new Error(`setup -> ${setup.status}: ${await setup.text()}`);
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

test('link chips fetch titles lazily, near the viewport and with bounded concurrency', () => {
  assert.match(appSource, /LINK_TITLE_MAX_IN_FLIGHT = 3/);
  assert.match(appSource, /new IntersectionObserver\(/);
  assert.match(appSource, /observeLinkChip\(anchor, label, href\);/);
  const chip = appSource.slice(appSource.indexOf('function linkChip(url)'), appSource.indexOf('let linkChipSyncFrame'));
  assert.doesNotMatch(chip, /applyLinkTitle\(anchor, label, href\)/);
  assert.match(appSource, /function pruneObservedLinkChips\(\)/);
});

test('server link-title fetches are queued, persistent and abortable', () => {
  assert.match(serverSource, /LINK_TITLE_MAX_CONCURRENT = 4/);
  assert.match(serverSource, /LINK_TITLE_MAX_QUEUE = 96/);
  assert.match(serverSource, /LINK_TITLE_FAILURE_TTL =/);
  assert.match(serverSource, /function queueLinkTitleFetch\(task\)/);
  assert.match(serverSource, /AbortSignal\.any\(\[signal, timeout\]\)/);
  assert.match(serverSource, /FROM link_titles WHERE key = \?/);
  assert.match(serverSource, /INSERT INTO link_titles/);
  const dbSource = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
  assert.match(dbSource, /CREATE TABLE IF NOT EXISTS link_titles/);
});

test('link-title rejects malformed URLs and caches misses across lookups', async () => {
  const missing = await request('/api/link-title');
  assert.equal(missing.status, 400);
  const newline = await request(`/api/link-title?url=${encodeURIComponent('https://example.com/path\n\nwords')}`);
  assert.equal(newline.status, 400);
  const space = await request('/api/link-title?url=https%3A%2F%2Fexample.com%2Fa%20b');
  assert.equal(space.status, 400);

  const privateUrl = 'http://127.0.0.1:1/private';
  const first = await request(`/api/link-title?url=${encodeURIComponent(privateUrl)}`);
  assert.equal(first.status, 200);
  const firstData = await first.json();
  assert.equal(firstData.title, '');
  const row = await readRow(path.join(tmpDir, 'todo.db'), 'SELECT key, title FROM link_titles WHERE key = ?', [privateUrl]);
  assert.equal(row.title, '');
  const second = await request(`/api/link-title?url=${encodeURIComponent(privateUrl)}`);
  assert.equal(second.status, 200);
  assert.equal((await second.json()).title, '');
});
