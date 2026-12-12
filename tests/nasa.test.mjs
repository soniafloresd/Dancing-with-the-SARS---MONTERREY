import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getOptical } from '../public/aqua-nasa.mjs';
import { RESERVOIRS } from '../src/config.mjs';
import { cmrGeometry, coversPoint } from '../src/catalog.mjs';

const local = '/data/nasa/la-boca-2022.json';
const load = async path => JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8'));
const saved = await load(local);
const day = '2022-07-20';
const [sample] = saved[day].entries;
const cmr = (entry, hits = entry.length) => Response.json({ feed: { entry } }, { headers: { 'CMR-Hits': String(hits) } });
const refresh = handler => getOptical(day, {
  refresh: true,
  fetchImpl: async url => url === local ? Response.json(saved) : handler(url),
});

test('all three La Boca radar dates have traceable HLS metadata with independent footprint and UTC checks', async () => {
  const { point } = RESERVOIRS.find(r => r.id === 'la-boca');
  const sar = await load('/data/sar/index.json');
  const observations = sar.observations.filter(o => o.areaId === 'la-boca' && o.date.startsWith('2022-'));
  assert.equal(observations.length, 3);
  for (const { date } of observations) {
    const result = await getOptical(date, { fetchImpl: async url => {
      assert.equal(url, local);
      return Response.json(saved);
    } });
    assert.equal(result.source, 'snapshot');
    assert.equal(result.warning, null);
    assert.equal(result.date, date.slice(0, 10));
    const params = new URL(result.url).searchParams;
    assert.equal(params.get('point'), point.map(v => v.toFixed(6)).join(','));
    assert.equal(params.get('collection_concept_id'), 'C2021957657-LPCLOUD');
    const [from, to] = params.get('temporal').split(',').map(Date.parse);
    assert.equal(Date.parse(result.date) - from, 3 * 86400000);
    assert.equal(to - from + 1, 7 * 86400000);
    assert.ok(result.scenes.length > 0);
    for (const scene of result.scenes) {
      const record = saved[result.date].entries.find(e => e.id === scene.id);
      assert.ok(coversPoint(cmrGeometry(record), point));
      assert.ok(from <= Date.parse(scene.date) && Date.parse(scene.date) <= to);
      assert.equal(scene.url, `https://cmr.earthdata.nasa.gov/search/concepts/${scene.id}.umm_json`);
    }
  }
});

test('a complete refresh preserves zero cloud cover, missing cover and empty results separately', async () => {
  for (const [cloud_cover, expected] of [['0', 0], ['17', 17], [undefined, null], [null, null], ['-1', null]]) {
    const result = await refresh(url => {
      assert.equal(url, saved[day].url);
      return cmr([{ ...sample, cloud_cover }]);
    });
    assert.equal(result.source, 'live');
    assert.equal(result.scenes[0].cloudCover, expected);
  }
  const empty = await refresh(() => cmr([]));
  assert.equal(empty.source, 'live');
  assert.deepEqual(empty.scenes, []);
});

test('unavailable, incomplete, duplicate or mismatched CMR results keep the dated snapshot', async () => {
  for (const handler of [
    () => { throw new TypeError('offline'); },
    () => new Response(null, { status: 503 }),
    () => Response.json({ feed: { entry: [] } }),
    () => cmr([], 1),
    () => cmr([sample, sample]),
    () => cmr([{ ...sample, polygons: null }]),
    () => cmr([{ ...sample, polygons: [['1 0 1 1 0 1 0 0 1 0']] }]),
    () => cmr([{ ...sample, time_start: '2022-12-01T00:00:00Z' }]),
    () => cmr([{ ...sample, collection_concept_id: 'C0-OTHER' }]),
  ]) {
    const result = await refresh(handler);
    assert.equal(result.source, 'snapshot');
    assert.equal(result.warning, 'cmr-unavailable');
    assert.equal(result.fetchedAt, saved[day].fetchedAt);
    assert.equal(result.scenes[0].id, sample.id);
  }
});

test('a different date or unavailable local evidence cannot silently substitute another result', async () => {
  await assert.rejects(getOptical('2022-07-21'), RangeError);
  await assert.rejects(getOptical(day, { fetchImpl: async () => Response.json({ [day]: saved['2022-01-09'] }) }));
  await assert.rejects(getOptical(day, { refresh: true, fetchImpl: async () => new Response(null, { status: 503 }) }));
});
