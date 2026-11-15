import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { RESERVOIRS } from '../src/config.mjs';
import { createAquaMap } from '../public/aqua-map.mjs';

// This exercises real Leaflet and real geometries in a DOM implementation.
// Fixed dimensions/SVG capability emulate missing DOM APIs, not visual rendering.
// It does not claim browser layout, screenshot or raster alignment verification.
async function fixture(t) {
  const dom = new JSDOM('<div id="map"></div>', { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const previous = Object.fromEntries(['window', 'document', 'ResizeObserver', 'fetch'].map(key => [key, globalThis[key]]));
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  dom.window.SVGSVGElement.prototype.createSVGRect = () => ({});
  dom.window.eval(await readFile(new URL('../node_modules/leaflet/dist/leaflet.js', import.meta.url), 'utf8'));
  const fittedBounds = [];
  const fitBounds = dom.window.L.Map.prototype.fitBounds;
  dom.window.L.Map.prototype.fitBounds = function(bounds, options) {
    fittedBounds.push({ bounds, options, zoomSnap: this.options.zoomSnap });
    return fitBounds.call(this, bounds, options);
  };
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
  const errors = [], statuses = [];
  const map = createAquaMap(element, { reservoirs: RESERVOIRS, onSelect() {}, onError: error => errors.push(error), onLayerStatus: event => statuses.push(event) });
  t.after(() => { map.destroy(); dom.window.close(); for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  map.setBase('local');
  const image = (pane = 'urban') => element.querySelector(`.leaflet-${pane}-pane img`);
  const load = img => {
    Object.defineProperties(img, { naturalWidth: { value: 1000, configurable: true }, naturalHeight: { value: 925, configurable: true } });
    img.dispatchEvent(new dom.window.Event('load'));
  };
  const error = img => img.dispatchEvent(new dom.window.Event('error'));
  return { dom, element, map, sar, urban, nisar, errors, statuses, requested, fittedBounds, image, load, error, status: () => statuses.at(-1) };
}

test('real Leaflet isolates water, NISAR and genuine GHSL comparisons while reusing static layers/renderers', async t => {
  const { element, map, sar, urban, nisar, errors, requested } = await fixture(t);
  const state = { sar, urban, nisar, date: '2022-07-20', beforeDate: '2022-01-09', compare: false,
    layers: { water: true, radar: true, urban: true, satellite: true, nisar: false } };
  map.setBase('local'); await map.update(state);
  assert.deepEqual(errors, []);
  assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img').length, 1);
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane path').length, 1);
  assert.equal(requested.some(url => /cerro-prieto.*07-20.*water|el-cuchillo.*07-20.*water/.test(url)), false);
  const opticalImage = element.querySelector('.leaflet-optical-pane img'); assert.ok(opticalImage);
  for (let i = 0; i < 4; i++) {
    await map.update({ ...state, date: i % 2 ? '2022-07-20' : '2022-11-17', compare: true });
    map.setDivider(35 + i * 10); map.focus(i % 2 ? 'la-boca' : 'cerro-prieto');
  }
  assert.equal(element.querySelector('.leaflet-optical-pane img'), opticalImage, 'Unchanged context images should not be recreated');
  assert.equal(element.querySelectorAll('.leaflet-beforeRadar-pane img, .leaflet-afterRadar-pane img').length, 0, 'comparison uses water geometry, even when a legacy caller opts into raw radar');
  assert.equal(element.querySelectorAll('.leaflet-beforeWater-pane svg').length, 1);
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane svg').length, 1);
  assert.match(element.querySelector('.leaflet-afterWater-pane').style.clipPath, /^polygon\(/);
  await map.update({ ...state, date: '2026-11-06', layers: { ...state.layers, water: false, radar: false, nisar: true } });
  assert.equal(element.querySelectorAll('.leaflet-nisar-pane img').length, 1);
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane path').length, 0);
  assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img').length, 0);
  assert.equal(element.querySelector('.leaflet-afterWater-pane').style.clipPath, '');
  const urbanState = { ...state, date: '2020', beforeDate: '1975', compare: true, comparisonKind: 'urban',
    layers: { ...state.layers, water: true, radar: true, nisar: true } };
  await map.update(urbanState);
  const beforeUrban = element.querySelector('.leaflet-beforeUrban-pane img');
  const afterUrban = element.querySelector('.leaflet-urban-pane img');
  assert.ok(beforeUrban.src.endsWith('/data/urban/ghsl-built-1975.webp'));
  assert.ok(afterUrban.src.endsWith('/data/urban/ghsl-built-2020.webp'), 'the selected 2020 epoch uses its actual raster');
  assert.equal(beforeUrban.style.width, afterUrban.style.width, 'the actual GHSL layers share their fixed study bounds');
  assert.equal(beforeUrban.style.height, afterUrban.style.height);
  for (const name of ['beforeUrban', 'urban']) assert.match(element.querySelector(`.leaflet-${name}-pane`).style.clipPath, /^polygon\(/);
  assert.notEqual(element.querySelector('.leaflet-beforeUrban-pane').style.clipPath, element.querySelector('.leaflet-urban-pane').style.clipPath);
  for (const name of ['beforeWater', 'afterWater']) {
    assert.equal(element.querySelectorAll(`.leaflet-${name}-pane path`).length, 0);
    assert.equal(element.querySelector(`.leaflet-${name}-pane`).style.clipPath, '');
  }
  assert.equal(element.querySelectorAll('.leaflet-nisar-pane img, .leaflet-beforeRadar-pane img, .leaflet-afterRadar-pane img').length, 0);
  await map.update(urbanState);
  assert.equal(element.querySelector('.leaflet-beforeUrban-pane img'), beforeUrban, 'identical epoch pairs reuse the original image elements');
  assert.equal(element.querySelector('.leaflet-urban-pane img'), afterUrban);
  const previousClip = element.querySelector('.leaflet-beforeUrban-pane').style.clipPath;
  map.setDivider(22);
  assert.notEqual(element.querySelector('.leaflet-beforeUrban-pane').style.clipPath, previousClip);
  await map.update({ ...urbanState, beforeDate: '1990' });
  assert.ok(element.querySelector('.leaflet-beforeUrban-pane img').src.endsWith('/data/urban/ghsl-built-1990.webp'), 'changing only the before epoch invalidates the pair cache');
  await map.update({ ...urbanState, compare: false });
  assert.equal(element.querySelectorAll('.leaflet-beforeUrban-pane img').length, 0);
  assert.equal(element.querySelector('.leaflet-urban-pane').style.clipPath, '');
  await map.update({ ...state, date: '2022-11-17', compare: true });
  assert.equal(element.querySelectorAll('.leaflet-beforeUrban-pane img').length, 0);
  assert.equal(element.querySelector('.leaflet-urban-pane').style.clipPath, '');
  assert.match(element.querySelector('.leaflet-afterWater-pane').style.clipPath, /^polygon\(/);
  assert.equal(element.querySelectorAll('.leaflet-beforeWater-pane svg').length, 1);
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane svg').length, 1);
  assert.equal(element.querySelector('.leaflet-optical-pane img'), opticalImage);
  assert.deepEqual(errors, []);
});

test('main map defaults to water geometry and focuses actual SAR bounds with truthful fallbacks', async t => {
  const { element, map, sar, urban, nisar, fittedBounds } = await fixture(t);
  const state = { sar, urban, nisar, date: '2022-11-17', compare: false, layers: { water: true, satellite: true } };
  await map.update(state);
  assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img').length, 0, 'raw crop requires explicit opt-in');
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane path').length, 1);
  map.focus('la-boca');
  const actual = sar.observations.find(o => o.areaId === 'la-boca' && o.date.startsWith('2022-11-17')).assets.bounds;
  assert.deepEqual(fittedBounds.at(-1).bounds, actual);
  assert.equal(fittedBounds.at(-1).zoomSnap, .25);
  await map.update({ ...state, date: '1900' }); map.focus('la-boca');
  assert.deepEqual(fittedBounds.at(-1).bounds, urban.layers.find(layer => layer.role === 'satellite_context' && layer.areaId === 'la-boca').bounds);
  await map.update({ ...state, date: '1900', urban: { observations: [], layers: [] } }); map.focus('la-boca');
  const [w, s, e, n] = RESERVOIRS.find(area => area.id === 'la-boca').bbox;
  assert.deepEqual(fittedBounds.at(-1).bounds, [[s, w], [n, e]]);
});

test('quality-rejected acquisitions show their authentic radar, including each comparison side',async t=>{
  const {element,map,sar,urban,nisar,errors}=await fixture(t);
  map.select('cerro-prieto');
  const state={sar,urban,nisar,date:'2022-07-20',beforeDate:'2022-01-09',compare:false,layers:{water:true,satellite:true}};
  await map.update(state);
  const failed=sar.observations.find(row=>row.areaId==='cerro-prieto'&&row.date.startsWith('2022-07-20'));
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane path').length,0);
  assert.ok(element.querySelector('.leaflet-afterRadar-pane img').src.endsWith(failed.assets.radarImage));
  await map.update({...state,compare:true});
  assert.equal(element.querySelectorAll('.leaflet-beforeWater-pane path').length,1);
  assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img').length,1);
  assert.match(element.querySelector('.leaflet-afterRadar-pane').style.clipPath,/^polygon/);
  await map.update({...state,date:'2022-11-17',beforeDate:'2022-07-20',compare:true});
  assert.equal(element.querySelectorAll('.leaflet-beforeRadar-pane img').length,1);
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane path').length,1);
  assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img').length,0);
  await map.update({...state,layers:{satellite:true}});
  assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img, .leaflet-beforeRadar-pane img, .leaflet-afterWater-pane path, .leaflet-beforeWater-pane path').length,0,'storage/location mode clears every radar visual');
  assert.deepEqual(errors,[]);
});

test('unknown dates clear observation layers while real optical context survives', async t => {
  const { element, map, sar, urban, nisar, image, load, status, errors } = await fixture(t);
  const state = { sar, urban, nisar, date:'2022-11-17', compare:false, layers:{water:true,radar:true,urban:true,satellite:true} };
  await map.update(state);
  assert.ok(element.querySelectorAll('.leaflet-afterWater-pane path').length > 0);
  assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img').length,1);
  const optical = element.querySelector('.leaflet-optical-pane img');
  for (const year of ['1995','2016','2019','2023']) {
    await map.update({...state,date:year});
    assert.equal(element.querySelectorAll('.leaflet-afterWater-pane path, .leaflet-beforeWater-pane path').length,0, `${year} must not retain a mask from an earlier year`);
    assert.equal(element.querySelectorAll('.leaflet-afterRadar-pane img').length,0);
    assert.equal(element.querySelector('.leaflet-optical-pane img'),optical);
    if(year==='1995') {assert.ok(image().src.endsWith('/ghsl-built-1995.webp'));load(image());assert.equal(status().status,'ready');}
    else {assert.equal(image(),null);assert.equal(status().status,'unavailable');}
  }
  await map.update({...state,date:'2022-11-17'});
  assert.equal(element.querySelectorAll('.leaflet-afterWater-pane path').length,1);
  assert.deepEqual(errors,[]);
});

test('GHSL ignores obsolete loads across rapid epochs and reuses a loaded actual epoch', async t => {
  const { map, sar, urban, image, load, error, status, statuses } = await fixture(t);
  const state = { sar, urban, date: '1980', compare: false, layers: { urban: true } };
  await map.update(state); const first = image();
  assert.equal(status().status, 'loading'); assert.equal(first.style.opacity, '0');
  await map.update({ ...state, date: '1985' }); const second = image();
  await map.update(state); const current = image();
  assert.notEqual(current, first);
  load(first); load(second);
  assert.equal(status().status, 'loading', 'late loads from removed epochs cannot mark the current epoch ready');
  load(current);
  assert.equal(status().status, 'ready'); assert.equal(status().date, '1980');
  assert.equal(current.style.opacity, '0.65');
  await map.update({ ...state, date: '1982' });
  assert.equal(image(), null, 'a query between epochs cannot retain a different epoch as its own');
  assert.equal(status().requestedDate, '1982'); assert.equal(status().status, 'unavailable');
  await map.update({ ...state, layers: { urban: false } });
  assert.equal(status().status, 'disabled'); assert.equal(image(), null);
  const count = statuses.length; error(current); assert.equal(statuses.length, count);
  await map.update({ ...state, date: '1960' });
  assert.equal(status().status, 'unavailable'); assert.equal(status().date, null); assert.equal(image(), null);
});

test('GHSL timeouts retry twice and manual retry recovers without stale image events', async t => {
  const { map, sar, urban, image, load, error, status, statuses } = await fixture(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const state = { sar, urban, date: '2020', compare: false, layers: { urban: true } };
  await map.update(state); const first = image();
  t.mock.timers.tick(12000);
  assert.equal(status().status, 'error'); assert.equal(status().reason, 'load_timeout'); assert.equal(status().automaticRetry, true);
  t.mock.timers.tick(650); const second = image();
  assert.notEqual(second, first); assert.match(second.src, /aqua_retry=/);
  assert.equal(status().attempt, 2); assert.equal(status().status, 'loading');
  load(first); assert.equal(status().status, 'loading');
  error(second); t.mock.timers.tick(1300); const third = image();
  assert.equal(status().attempt, 3); error(third);
  assert.equal(status().status, 'error'); assert.equal(status().automaticRetry, false);
  t.mock.timers.tick(60000); assert.equal(image(), third, 'automatic retries stop after three attempts');
  assert.equal(map.retryLayer('not-a-layer'), false);
  assert.equal(map.retryLayer('urban'), true); const fourth = image();
  assert.notEqual(fourth, third); assert.equal(status().attempt, 4);
  load(fourth); assert.equal(status().status, 'ready');
  assert.equal(map.retryLayer('urban'), false, 'a decoded image does not need a reload');
  await map.update({ ...state, date: '1990' }); error(image());
  await map.update({ ...state, layers: {} }); const count = statuses.length;
  t.mock.timers.tick(60000); assert.equal(statuses.length, count, 'disabling cancels pending retries');
});

test('GHSL comparison reports both images and repairs invalid bounds without discarding the ready side', async t => {
  const { map, sar, urban, image, load, error, status } = await fixture(t);
  const state = { sar, urban, date: '2020', beforeDate: '1975', compare: true, comparisonKind: 'urban', layers: { urban: true } };
  await map.update(state); const before = image('beforeUrban'), after = image();
  load(after); assert.equal(status().status, 'loading');
  error(before); assert.equal(status().status, 'error');
  map.retryLayer('urban'); assert.equal(image(), after, 'manual retry preserves a decoded comparison side');
  load(image('beforeUrban')); assert.equal(status().status, 'ready'); assert.equal(status().beforeDate, '1975');
  const invalidUrban = structuredClone(urban);
  invalidUrban.layers.find(layer => layer.id === 'ghsl-built-1990').bounds = [[26, -100], [25.5, -100.6]];
  await map.update({ ...state, urban: invalidUrban, beforeDate: '1990' });
  assert.equal(status().status, 'error'); assert.equal(status().reason, 'invalid_bounds'); assert.equal(status().automaticRetry, false);
  assert.equal(image('beforeUrban'), null); assert.equal(image(), after);
  await map.update({ ...state, beforeDate: '1990' });
  load(image('beforeUrban')); assert.equal(status().status, 'ready'); assert.equal(status().beforeDate, '1990');
  const unsafeUrban = structuredClone(urban);
  unsafeUrban.layers.find(layer => layer.id === 'ghsl-built-1995').url = 'javascript:alert(1)';
  await map.update({ ...state, urban: unsafeUrban, beforeDate: '1995' });
  assert.equal(status().reason, 'invalid_url'); assert.equal(status().automaticRetry, false); assert.equal(image('beforeUrban'), null);
});

test('retired GHSL images detach Leaflet zoom listeners before focusing another area', async t => {
  const { map, sar, urban, image, error, load, status } = await fixture(t);
  const state = { sar, urban, date: '1980', compare: false, layers: { urban: true } };
  await map.update(state); load(image());
  for (const date of ['1985', '1975', '2020']) {
    await map.update({ ...state, date }); load(image());
    assert.doesNotThrow(() => map.focus('el-cuchillo'));
    assert.doesNotThrow(() => map.focus('monterrey'), 'removed images must no longer receive zoom/viewreset events');
  }
  await map.update({ ...state, date: '1990' }); error(image());
  map.retryLayer('urban'); load(image());
  assert.doesNotThrow(() => map.focus('la-boca'));
  assert.doesNotThrow(() => map.focus('monterrey'), 'retry replacement also unregisters the previous image');
  assert.equal(status().status, 'ready');
  await map.update({ ...state, layers: {} });
  assert.doesNotThrow(() => map.fitRegion());
});
