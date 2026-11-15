import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { RESERVOIRS } from '../src/config.mjs';
import { createAquaMap } from '../public/aqua-map.mjs';

// This exercises real Leaflet and real geometries in a DOM implementation.
// Fixed dimensions/SVG capability emulate missing DOM APIs, not visual rendering.
// It does not claim browser layout, screenshot or raster alignment verification.
test('real Leaflet excludes rejected water masks, isolates NISAR previews, and reuses static layers/renderers', async t => {
  const dom = new JSDOM('<div id="map"></div>', { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const previous = Object.fromEntries(['window', 'document', 'ResizeObserver', 'fetch'].map(key => [key, globalThis[key]]));
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  dom.window.SVGSVGElement.prototype.createSVGRect = () => ({});
  dom.window.eval(await readFile(new URL('../node_modules/leaflet/dist/leaflet.js', import.meta.url), 'utf8'));
  const requested = [];
  globalThis.fetch = async url => {
    assert.ok(url.startsWith('/data/'), `Unexpected external request: ${url}`); requested.push(url);
    return new Response(await readFile(new URL(`../public${url}`, import.meta.url)), { headers: { 'Content-Type': 'application/json' } });
  };
  const element = document.getElementById('map');
  Object.defineProperties(element, { clientWidth: { value: 900 }, clientHeight: { value: 600 } });
  element.getBoundingClientRect = () => ({ width: 900, height: 600, top: 0, left: 0, bottom: 600, right: 900, x: 0, y: 0 });
  const read = async file => JSON.parse(await readFile(new URL(`../public/data/${file}`, import.meta.url), 'utf8'));
  const [sar, urban, nisar] = await Promise.all([read('sar/index.json'), read('urban/index.json'), read('sar/nisar-browse.json')]);
  const errors = []; const map = createAquaMap(element, { reservoirs: RESERVOIRS, onSelect() {}, onError: error => errors.push(error) });
  t.after(() => { map.destroy(); dom.window.close(); for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  const state = { sar, urban, nisar, date: '2022-07-20', beforeDate: '2022-01-09', compare: false,
    layers: { water: true, radar: true, urban: true, satellite: true, nisar: false } };
  map.setBase('local'); await map.update(state);
  assert.deepEqual(errors, []);
  assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img').length, 3);
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane path').length, 1);
  assert.equal(requested.some(url => /cerro-prieto.*07-20.*water|el-cuchillo.*07-20.*water/.test(url)), false);
  const opticalImage = element.querySelector('.leaflet-optical-pane img'); assert.ok(opticalImage);
  for (let i = 0; i < 4; i++) {
    await map.update({ ...state, date: i % 2 ? '2022-07-20' : '2022-11-17', compare: true });
    map.setDivider(35 + i * 10); map.focus(i % 2 ? 'la-boca' : 'cerro-prieto');
  }
  assert.equal(element.querySelector('.leaflet-optical-pane img'), opticalImage, 'Unchanged context images should not be recreated');
  assert.equal(element.querySelectorAll('.leaflet-beforeWater-pane svg').length, 1);
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane svg').length, 1);
  assert.match(element.querySelector('.leaflet-afterWater-pane').style.clipPath, /^polygon\(/);
  await map.update({ ...state, date: '2026-11-06', layers: { ...state.layers, water: false, radar: false, nisar: true } });
  assert.equal(element.querySelectorAll('.leaflet-nisar-pane img').length, 3);
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane path').length, 0);
  assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img').length, 0);
  assert.equal(element.querySelector('.leaflet-afterWater-pane').style.clipPath, '');
  assert.deepEqual(errors, []);
});
