import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { renderResearch } from '../public/research.mjs';

const load = async url => JSON.parse(await readFile(new URL('../public' + url, import.meta.url), 'utf8'));
const sar = await load('/data/sar/index.json');
const storage = await load('/data/hydrology/storage.json');
const optical = await load('/data/optical/index.json');
const saved = await load('/data/nasa/la-boca-2022.json');
const local = async url => Response.json(await load(url));
const options = {
  sar, storage, optical, name: 'La Boca', areaId: 'la-boca', date: '2022-07-20T00:42:27.809937Z',
  beforeDate: '2022-01-09T00:42:22.434662Z', lang: 'en', fetchImpl: local,
};

function panel(t) {
  const dom = new JSDOM('<div id="research"></div>');
  t.after(() => dom.window.close());
  return dom.window.document.querySelector('#research');
}

test('research pairs the selected and baseline observations without changing measurement dates', async t => {
  const root = panel(t);
  await renderResearch(root, options);
  const [current, previous] = root.querySelectorAll('tbody tr');
  assert.match(current.textContent, /Jul 20, 2022.*0\.7454 km²/s);
  assert.match(current.textContent, /3\.2 hm³Jun 2022/);
  assert.match(previous.textContent, /Jan 9, 2022.*2\.3294 km²/s);
  assert.equal(root.querySelectorAll('details').length, 2);
  assert.match(root.querySelector('details').textContent, /IoU 0\.647/);
  const [csv, json] = root.querySelectorAll('a[download]');
  assert.equal(csv.download, 'la-boca_2022-01-09_2022-07-20.csv');
  const decode = a => decodeURIComponent(a.href.slice(a.href.indexOf(',') + 1));
  assert.match(decode(csv), /storage,2022-06,month,3\.2,hm3/);
  assert.equal(JSON.parse(decode(json)).current.optical.date, '2022-07-18T17:26:51.561000Z');
  assert.equal(root.querySelector('section a').href, 'https://cmr.earthdata.nasa.gov/search/concepts/G2362303633-LPCLOUD.umm_json');
  assert.match(root.querySelector('section').textContent, /17% tile cloud cover/);
  assert.match(root.querySelector('section').textContent, /Saved query/);
  const nasa = JSON.parse(decode(root.querySelector('section a[download]')));
  assert.equal(nasa.scenes[0].id, 'G2362303633-LPCLOUD');
  assert.equal(nasa.url, saved['2022-07-20'].url);
});

test('Spanish view shows official estimates, cloud limitations and rejected masks without inventing measurements', async t => {
  const root = panel(t);
  const settings = { ...options, lang: 'es', beforeDate: '' };
  await renderResearch(root, { ...settings, date: '2022-11-17' });
  assert.match(root.querySelector('tbody').textContent, /estimación/);
  assert.match(root.querySelector('details').textContent, /nubes/);
  await renderResearch(root, { ...settings, name: 'Cerro Prieto', areaId: 'cerro-prieto' });
  assert.match(root.querySelector('tbody').textContent, /Rechazada/);
  assert.doesNotMatch(root.querySelector('tbody').textContent, /km²/);
  assert.equal(root.querySelector('section, a[href$=".geojson"]'), null);
  await renderResearch(root, { ...settings, date: '2015-11-18' });
  assert.match(root.querySelector('tbody').textContent, /Sin registro/);
  assert.equal(root.querySelector('section'), null);
});

test('failed metadata checks disable downloads and offer a fresh retry', async t => {
  const root = panel(t);
  await renderResearch(root, { ...options, fetchImpl: async () => new Response('', { status: 503 }) });
  assert.ok(root.querySelector('[role=alert]'));
  assert.equal(root.querySelector('a[download]'), null);
  assert.match(root.querySelector('button').textContent, /Try again/);
});

test('CMR refresh retains the saved date on failure and recovers on a subsequent request', async t => {
  const root = panel(t);
  const july = saved['2022-07-20'];
  let live = false;
  const fetchImpl = async url => {
    if (url === '/data/nasa/la-boca-2022.json') return Response.json(saved);
    if (url !== july.url) return local(url);
    return live ? Response.json({ feed: { entry: [] } }, { headers: { 'CMR-Hits': '0' } }) : new Response('', { status: 503 });
  };
  await renderResearch(root, { ...options, fetchImpl });
  const status = root.querySelector('[role=status]');
  const stamp = status.textContent;
  const refresh = root.querySelector('section button');
  refresh.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(status.textContent, /Could not refresh/);
  assert.ok(status.textContent.endsWith(stamp));
  live = true;
  refresh.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(status.textContent, /Live query/);
  assert.match(root.textContent, /No matching tiles/);
  assert.equal(root.querySelector('.rs-scene'), null);
});

test('late NASA responses cannot overwrite a different investigation after reopening', async t => {
  const root = panel(t);
  const started = Promise.withResolvers(), pending = Promise.withResolvers();
  const fetchImpl = async url => {
    if (url !== '/data/nasa/la-boca-2022.json') return local(url);
    started.resolve();
    return pending.promise;
  };
  const first = renderResearch(root, { ...options, fetchImpl });
  await started.promise;
  await renderResearch(root, { ...options, areaId: 'el-cuchillo', name: 'El Cuchillo' });
  pending.resolve(Response.json(saved));
  await first;
  assert.match(root.textContent, /El Cuchillo/);
  assert.doesNotMatch(root.textContent, /NASA|La Boca/);
});
