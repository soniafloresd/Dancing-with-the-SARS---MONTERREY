import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { createServer } from '../src/server.mjs';
import { RESERVOIRS, COLLECTIONS } from '../src/config.mjs';

const reservoir = RESERVOIRS[0];

function emptyCmrResponse() {
  return new Response(JSON.stringify({ feed: { entry: [] } }), {
    headers: { 'Content-Type': 'application/json', 'CMR-Hits': '0' },
  });
}

function savedCatalog() {
  return { schemaVersion: 1, generatedAt: '2026-11-14T12:00:00.000Z', source: 'live', reservoir,
    collections: COLLECTIONS.map(collection => ({ ...collection, complete: true, totalHits: 1,
      granules: [{ id: `saved-${collection.id}`, title: 'Preserved observation' }] })) };
}

async function setup(t, fetchImpl, snapshot) {
  const temporaryRoot = path.resolve(os.tmpdir());
  const dataDir = await mkdtemp(path.join(temporaryRoot, 'waterpulse-tests-'));
  const filename = path.join(dataDir, `${reservoir.id}.json`);
  if (snapshot) await writeFile(filename, JSON.stringify(snapshot));
  const server = createServer({ dataDir, fetchImpl });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeIdleConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    assert.equal(path.dirname(path.resolve(dataDir)), temporaryRoot);
    assert.ok(path.basename(dataDir).startsWith('waterpulse-tests-'));
    await rm(dataDir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, filename, request: requestPath => fetch(`${base}${requestPath}`) };
}

// Passing a raw path prevents the test client normalizing traversal before the server sees it.
function rawRequest(base, requestPath) {
  return new Promise((resolve, reject) => {
    const url = new URL(base);
    http.get({ hostname: url.hostname, port: url.port, path: requestPath }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body }));
    }).on('error', reject);
  });
}

test('HTTP rejects unknown reservoirs without producing a fabricated empty catalog', async t => {
  const app = await setup(t, async () => { throw new Error('No upstream request expected'); });
  const response = await app.request('/api/catalog?reservoir=unlisted-reservoir');
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'Presa desconocida.');
});

test('static routes cannot escape public/vendor directories or expose source and package files', async t => {
  const app = await setup(t, async () => emptyCmrResponse());
  for (const requestPath of [
    '/%2e%2e%2fpackage.json', '/..%5cpackage.json', '/src/config.mjs',
    '/vendor/leaflet/%2e%2e%2fpackage.json',
    '/vendor/leaflet/..%5c..%5c..%5cpackage.json',
    '/docs/../package.json', '/data/cerro-prieto.json',
  ]) {
    const response = await rawRequest(app.base, requestPath);
    assert.equal(response.status, 404, requestPath);
    assert.doesNotMatch(response.body, /"dependencies"|export const RESERVOIRS/);
  }
});

test('existing snapshot remains usable when all live collection requests fail', async t => {
  const snapshot = savedCatalog();
  const app = await setup(t, async () => { throw new Error('Network offline'); }, snapshot);
  const response = await app.request('/api/catalog?reservoir=cerro-prieto&refresh=1');
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.source, 'snapshot');
  assert.equal(body.generatedAt, snapshot.generatedAt);
  assert.deepEqual(body.collections, snapshot.collections);
  assert.match(body.warning, /Network offline/);
  assert.deepEqual(JSON.parse(await readFile(app.filename, 'utf8')), snapshot);
});

test('a partially failed refresh preserves the last complete snapshot on disk and in the response', async t => {
  const snapshot = savedCatalog();
  const app = await setup(t, async url => {
    const collectionId = new URL(url).searchParams.get('collection_concept_id');
    return collectionId === COLLECTIONS[1].id
      ? new Response('Unavailable', { status: 503 }) : emptyCmrResponse();
  }, snapshot);
  const response = await app.request('/api/catalog?reservoir=cerro-prieto&refresh=1');
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.source, 'snapshot');
  assert.match(body.warning, /parcial/);
  assert.deepEqual(body.collections, snapshot.collections);
  assert.deepEqual(JSON.parse(await readFile(app.filename, 'utf8')), snapshot);
});

test('a genuine complete empty live catalog replaces an older nonempty snapshot', async t => {
  const snapshot = savedCatalog();
  const app = await setup(t, async () => emptyCmrResponse(), snapshot);
  const response = await app.request('/api/catalog?reservoir=cerro-prieto&refresh=1');
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.source, 'live');
  assert.ok(body.collections.every(collection => collection.complete && collection.totalHits === 0 && !collection.granules.length));
  const stored = JSON.parse(await readFile(app.filename, 'utf8'));
  assert.deepEqual(stored, body);
});

test('all upstream failures without a snapshot produce HTTP 502 rather than an empty success', async t => {
  const app = await setup(t, async () => new Response('Unavailable', { status: 503 }));
  const response = await app.request('/api/catalog?reservoir=cerro-prieto&refresh=1');
  const body = await response.json();
  assert.equal(response.status, 502);
  assert.match(body.error, /503/);
  assert.equal(body.collections, undefined);
  await assert.rejects(readFile(app.filename), { code: 'ENOENT' });
});

test('partial results without an old snapshot expose failed collections as unknown and are not persisted', async t => {
  const app = await setup(t, async url => new URL(url).searchParams.get('collection_concept_id') === COLLECTIONS[0].id
    ? new Response('Unavailable', { status: 503 }) : emptyCmrResponse());
  const response = await app.request('/api/catalog?reservoir=cerro-prieto&refresh=1');
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.match(body.warning, /parcial/);
  const failed = body.collections.find(collection => collection.id === COLLECTIONS[0].id);
  assert.equal(failed.totalHits, null);
  assert.equal(failed.complete, false);
  assert.match(failed.error, /503/);
  await assert.rejects(readFile(app.filename), { code: 'ENOENT' });
});
