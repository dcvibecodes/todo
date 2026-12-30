'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');

const ROOT = path.join(__dirname, '..');
const VERSIONED_ASSETS = [
  '/app.js',
  '/styles.css',
  '/fuzzy-search.js',
  '/view-state.js',
  '/status-sync.js',
  '/paste-text.js',
  '/clipboard-files.js',
  '/rich-text.js',
  '/shortcuts.js',
];

let child;
let tmpDir;
let base;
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

function hashFor(asset) {
  return crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(ROOT, 'public', asset.slice(1))))
    .digest('hex')
    .slice(0, 12);
}

test.before(async () => {
  tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'todo-static-cache-test-'));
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

test('HTML serves content-hashed first-party URLs and stays no-cache', async () => {
  for (const pathname of ['/', '/index.html']) {
    const response = await fetch(base + pathname);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-cache');
    const html = await response.text();
    for (const asset of VERSIONED_ASSETS) {
      const versioned = `${asset}?v=${hashFor(asset)}`;
      assert.ok(
        html.includes(`"${versioned}"`) || html.includes(`'${versioned}'`),
        `${pathname} should reference ${versioned}`
      );
    }
  }
  const fallback = await fetch(base + '/some/client/route');
  assert.equal(fallback.status, 200);
  assert.equal(fallback.headers.get('cache-control'), 'no-cache');
  assert.match(await fallback.text(), /\/app\.js\?v=[0-9a-f]{12}/);
});

test('only current content-hashed asset URLs are immutable; unversioned and stale URLs are no-cache', async () => {
  for (const asset of VERSIONED_ASSETS) {
    const hash = hashFor(asset);
    const fresh = await fetch(`${base}${asset}?v=${hash}`);
    assert.equal(fresh.status, 200);
    assert.equal(fresh.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.equal(
      await fresh.text(),
      fs.readFileSync(path.join(ROOT, 'public', asset.slice(1)), 'utf8')
    );

    const stale = await fetch(`${base}${asset}?v=000000000000`);
    assert.equal(stale.status, 200);
    assert.equal(stale.headers.get('cache-control'), 'no-cache');

    const unversioned = await fetch(`${base}${asset}`);
    assert.equal(unversioned.status, 200);
    assert.equal(unversioned.headers.get('cache-control'), 'no-cache');
  }
});

test('service worker HTML and script stay no-cache and match the versioned assets', async () => {
  const response = await fetch(`${base}/sw.js`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  const sw = await response.text();
  assert.doesNotMatch(sw, /__ASSET_VERSION__/);
  assert.doesNotMatch(sw, /workspace-v5\.21\.1/);
  assert.match(sw, /const CACHE = 'workspace-v[0-9a-f]{12}';/);
  for (const asset of VERSIONED_ASSETS) {
    const versioned = `${asset}?v=${hashFor(asset)}`;
    assert.ok(sw.includes(`'${versioned}'`), `service worker should precache ${versioned}`);
  }
  assert.ok(sw.includes("'/fonts/outfit-latin-var.woff2'"));
});

test('service worker uses cache-first only for versioned assets and stays out of its own cache', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.match(sw, /const VERSIONED_ASSETS = new Set\([\s\S]*asset\.includes\('\?v='\)/);
  assert.match(sw, /function isVersionedAsset\(url\)[\s\S]*VERSIONED_ASSETS\.has\(url\.pathname\) && url\.searchParams\.has\('v'\)/);
  assert.match(sw, /if \(url\.pathname === '\/sw\.js'\) return;/);
  assert.match(sw, /if \(isVersionedAsset\(url\)\) \{\s*event\.respondWith\(\s*caches\.match\(request\)\.then/);
  assert.ok(sw.indexOf('fetch(request)') > sw.indexOf("if (url.pathname === '/sw.js') return;"));
});
