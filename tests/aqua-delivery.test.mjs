import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from '../src/server.mjs';
import reservoirsHandler from '../api/reservoirs.js';
import catalogHandler from '../api/catalog.js';

test('the integrated application and every referenced processed asset are served with usable content types', async t => {
  const server = createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeIdleConnections(); await new Promise(resolve => server.close(resolve)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const root = await fetch(base); assert.equal(root.status, 200); assert.match(await root.text(), /AQUA PULSE/);
  const explorer = await fetch(base + '/explorer.html');
  assert.equal(await explorer.text(), await (await fetch(base)).text());
  const observatory = await fetch(base + '/aqua.html');
  assert.match(await observatory.text(), /groundwater-module/);
  assert.equal((await fetch(base + '/fonts/host-grotesk.woff2')).headers.get('content-type'), 'font/woff2');
  const legacy = await fetch(`${base}/index.html`); assert.equal(legacy.status, 200); assert.match(await legacy.text(), /WaterPulse/);
  for (const file of ['explorer.mjs', 'observation-map.mjs', 'field-guide.mjs', 'research.mjs', 'aqua.mjs', 'aqua-map.mjs', 'aqua-chart.mjs', 'aqua-data.mjs']) {
    const response = await fetch(`${base}/${file}`); assert.equal(response.status, 200); assert.match(response.headers.get('content-type'), /javascript/);
  }
  const assets = new Set();
  for (const file of ['sar/index.json', 'sar/nisar-browse.json', 'hydrology/storage.json', 'urban/index.json']) {
    const response = await fetch(`${base}/data/${file}`); assert.equal(response.status, 200);
    const data = await response.json(); const ids = new Set(data.sources.map(s => s.id));
    for (const row of data.observations) {
      assert.ok(ids.has(row.sourceId), row.id);
      assert.ok(row.value === null || Number.isFinite(row.value), row.id);
      if (row.quality === 'failed_quality') assert.equal(row.value, null, row.id);
      for (const value of Object.values(row.assets ?? {})) if (typeof value === 'string') assets.add(value);
    }
    for (const layer of data.layers) { assets.add(layer.url); if (layer.metadata) assets.add(layer.metadata); }
  }
  for (const asset of assets) {
    assert.ok(asset.startsWith('/data/'), asset);
    const response = await fetch(`${base}${asset}`); assert.equal(response.status, 200, asset);
    assert.notEqual(response.headers.get('content-type'), 'text/html', asset);
    assert.ok((await response.arrayBuffer()).byteLength > 0, asset);
  }
});

function invoke(handler, url, method = 'GET') {
  let body = '', statusCode = 200;
  const headers = new Map();
  const response = { setHeader: (k, v) => headers.set(k.toLowerCase(), v), end: value => { body = value ?? ''; },
    set statusCode(value) { statusCode = value; }, get statusCode() { return statusCode; } };
  return Promise.resolve(handler({ url, method }, response)).then(() => ({ statusCode, headers, body: body ? JSON.parse(body) : null }));
}
test('Vercel handlers preserve reservoir identity and snapshot evidence without filesystem writes', async () => {
  const reservoirs = await invoke(reservoirsHandler, '/api/reservoirs'); assert.equal(reservoirs.body.length, 3);
  const rejected = await invoke(catalogHandler, '/api/catalog?reservoir=invalid'); assert.equal(rejected.statusCode, 400);
  const catalog = await invoke(catalogHandler, '/api/catalog?reservoir=la-boca');
  assert.equal(catalog.statusCode, 200); assert.equal(catalog.body.reservoir.id, 'la-boca'); assert.equal(catalog.body.source, 'snapshot');
  const forbidden = await invoke(catalogHandler, '/api/catalog', 'POST'); assert.equal(forbidden.statusCode, 405);
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(config.outputDirectory, 'dist'); assert.equal(config.functions['api/catalog.js'].includeFiles, 'data/*.json');
});
