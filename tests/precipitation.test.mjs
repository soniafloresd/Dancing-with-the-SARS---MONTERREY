import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getPrecipitation } from '../public/precipitation.mjs';
import { RESERVOIRS } from '../src/config.mjs';

const path = '/data/nasa/precipitation-la-boca-2022.json';
const read = async (url) => JSON.parse(await readFile(new URL('../public' + url, import.meta.url), 'utf8'));
const saved = await read(path);
const july = '2022-07-20';
const local = async (url) => {
  assert.equal(url, path);
  return Response.json(saved);
};
const refresh = (handler) =>
  getPrecipitation(july, {
    refresh: true,
    fetchImpl: async (url) => (url === path ? local(url) : handler(url)),
  });

test('La Boca POWER totals cover the exact 30 complete UTC days before each radar pass', async () => {
  const observations = (await read('/data/sar/index.json')).observations.filter(
    (o) => o.areaId === 'la-boca' && o.date.startsWith('2022-'),
  );
  assert.equal(observations.length, 3);
  const { point } = RESERVOIRS.find((r) => r.id === 'la-boca');
  assert.deepEqual(
    observations.map((o) => o.date.slice(0, 10)),
    Object.keys(saved),
  );
  for (const { date } of observations) {
    const r = await getPrecipitation(date, { fetchImpl: local });
    assert.equal(r.source, 'snapshot');
    assert.equal(r.warning, null);
    assert.equal(r.quality, 'modeled_reanalysis');
    assert.equal(r.timeStandard, 'UTC');
    assert.equal(r.dataset, 'MERRA-2');
    const params = new URL(r.url).searchParams;
    assert.equal(params.get('longitude'), point[0].toFixed(6));
    assert.equal(params.get('latitude'), point[1].toFixed(6));
    assert.equal(params.get('time-standard'), 'UTC');
    assert.equal(r.days.length, 30);
    assert.equal(r.days[0].date, r.start);
    assert.equal(r.days.at(-1).date, r.end);
    for (const [i, day] of r.days.entries()) {
      assert.equal(Date.parse(r.date) - Date.parse(day.date), (30 - i) * 86400000);
      assert.equal(day.mm, saved[r.date].response.properties.parameter.PRECTOTCORR[day.date.replaceAll('-', '')]);
    }
    const sum = r.days.reduce((total, row) => total + Math.round(row.mm * 100), 0);
    assert.equal(r.totalMm, sum / 100);
  }
});

test('complete refresh treats 30 reported zero values as zero rainfall', async () => {
  const result = await refresh((url) => {
    assert.equal(url, saved[july].url);
    const response = structuredClone(saved[july].response);
    const values = response.properties.parameter.PRECTOTCORR;
    for (const key of Object.keys(values)) values[key] = 0;
    return Response.json(response);
  });
  assert.equal(result.source, 'live');
  assert.equal(result.totalMm, 0);
  assert.equal(result.warning, null);
});

test('never mixes a partial, shifted or inconsistent POWER refresh into the local archive', async () => {
  for (const change of [
    (r) => {
      r.header.time_standard = 'LST';
    },
    (r) => {
      r.header.sources = ['ERA5'];
    },
    (r) => {
      r.parameters.PRECTOTCORR.units = 'mm/hour';
    },
    (r) => {
      r.geometry.coordinates[0] += 0.1;
    },
    (r) => {
      r.properties.parameter.PRECTOTCORR['20220701'] = null;
    },
    (r) => {
      r.properties.parameter.PRECTOTCORR['20220701'] = -999;
    },
    (r) => {
      delete r.properties.parameter.PRECTOTCORR['20220701'];
    },
    (r) => {
      r.properties.parameter.PRECTOTCORR['20220720'] = 5;
    },
  ]) {
    const changed = structuredClone(saved[july].response);
    change(changed);
    const result = await refresh(() => Response.json(changed));
    assert.equal(result.warning, 'power-unavailable');
    assert.equal(result.source, 'snapshot');
    assert.equal(result.fetchedAt, saved[july].fetchedAt);
    assert.deepEqual(result.days, (await getPrecipitation(july, { fetchImpl: local })).days);
  }
  const offline = await refresh(() => {
    throw Error('offline');
  });
  assert.equal(offline.warning, 'power-unavailable');
});

test('rejects unsupported dates and unavailable or mismatched archive records', async () => {
  await assert.rejects(getPrecipitation('2022-07-19'), RangeError);
  await assert.rejects(
    getPrecipitation(july, { fetchImpl: () => Response.json({ [july]: saved['2022-01-09'] }) }),
  );
  await assert.rejects(
    getPrecipitation(july, { refresh: true, fetchImpl: () => new Response('', { status: 503 }) }),
  );
});
