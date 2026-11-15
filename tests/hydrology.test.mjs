import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStorageCsv, weatherObservations } from '../processing/hydrology/normalize.mjs';
import { buildStorage } from '../processing/hydrology/build-storage.mjs';
import { readFile } from 'node:fs/promises';

const options = { areaId: 'cerro-prieto', sourceId: 'official-test', dateColumn: 'Fecha', valueColumn: 'Almacenamiento', unit: 'Mm3' };

test('storage importer preserves missing dates and missing values without manufacturing a curve', () => {
  const rows = normalizeStorageCsv('Fecha,Almacenamiento\n01/01/2024,0\n03/01/2024,\n05/01/2024,12.5', options);
  assert.deepEqual(rows.map(x => [x.date, x.value]), [['2024-01-01', 0], ['2024-01-03', null], ['2024-01-05', 12.5]]);
  assert.equal(rows[1].quality, 'unavailable');
});

test('storage units must be explicit; cubic metres convert to hm3 exactly', () => {
  assert.equal(normalizeStorageCsv('Fecha,Almacenamiento\n2024-01-01,15080000', { ...options, unit: 'm3' })[0].value, 15.08);
  assert.throws(() => normalizeStorageCsv('Fecha,Almacenamiento\n2024-01-01,15', { ...options, unit: '%' }), /unit/i);
});

test('quoted decimal-comma CSV and metadata lines require an explicit parsing configuration', () => {
  const rows = normalizeStorageCsv('CONAGUA\nFecha;Almacenamiento\n16/06/2024;"15,08"', { ...options, delimiter: ';', decimal: ',', headerRow: 1 });
  assert.equal(rows[0].value, 15.08);
});

test('invalid dates, conflicting duplicate dates, and negative volumes fail loudly', () => {
  assert.throws(() => normalizeStorageCsv('Fecha,Almacenamiento\n31/02/2024,1', options), /date/i);
  assert.throws(() => normalizeStorageCsv('Fecha,Almacenamiento\n01/01/2024,1\n01/01/2024,2', options), /duplicate/i);
  assert.throws(() => normalizeStorageCsv('Fecha,Almacenamiento\n01/01/2024,-2', options), /negative/i);
});

test('weather preserves provider nulls and identifies reanalysis as estimated', () => {
  const data = { daily_units: { time: 'iso8601', precipitation_sum: 'mm', temperature_2m_mean: '°C', relative_humidity_2m_mean: '%', et0_fao_evapotranspiration: 'mm' }, daily: { time: ['2024-06-19'], precipitation_sum: [null], temperature_2m_mean: [25.4], relative_humidity_2m_mean: [84], et0_fao_evapotranspiration: [2] } };
  const rows = weatherObservations(data, 'cerro-prieto', 'era5-cp');
  assert.equal(rows.find(x => x.variable === 'precipitation').value, null);
  assert.equal(rows.find(x => x.variable === 'precipitation').quality, 'unavailable');
  assert.equal(rows.find(x => x.variable === 'temperature').quality, 'estimated');
  assert.equal(rows.find(x => x.variable === 'et0').unit, 'mm/day');
  assert.throws(() => weatherObservations({ ...data, daily_units: { ...data.daily_units, precipitation_sum: 'inch' } }, 'cerro-prieto', 'era5-cp'), /unit/i);
});

test('official report artifact separates monthly estimates and exact Alberto dates', () => {
  const data = buildStorage('2026-11-15T11:00:00Z');
  assert.equal(data.status, 'partial');
  const sources = new Set(data.sources.map(x => x.id));
  assert.equal(new Set(data.observations.map(x => x.id)).size, data.observations.length);
  for (const observation of data.observations) {
    assert.ok(sources.has(observation.sourceId));
    assert.equal(observation.unit, 'hm3');
    assert.ok(Number.isFinite(observation.value) && observation.value >= 0);
    if (observation.granularity === 'month') {
      assert.match(observation.date, /^\d{4}-\d{2}$/);
      assert.ok(observation.periodStart.startsWith(observation.date));
      assert.ok(observation.periodEnd.startsWith(observation.date));
    }
    if (observation.flags.includes('official_estimate')) assert.equal(observation.quality, 'estimated');
  }
  const alberto = data.observations.filter(x => x.sourceId === 'conagua-smn-cyclones-2024');
  assert.deepEqual([...new Set(alberto.map(x => x.date))], ['2024-06-16', '2024-06-25']);
  assert.equal(alberto.filter(x => x.date === '2024-06-25').reduce((n, x) => n + Math.round(x.value * 100), 0), 115719);
  assert.equal(data.observations.filter(x => x.date === '2022-09').every(x => x.quality === 'estimated'), true);
  assert.equal(data.observations.some(x => x.date === '2024-06-20'), false);
});

test('shipped weather has sourced model values at daily dates, never station-observed labels', async () => {
  const data = JSON.parse(await readFile(new URL('../public/data/hydrology/weather.json', import.meta.url), 'utf8'));
  const sources = new Set(data.sources.map(x => x.id));
  assert.equal(data.status, 'partial');
  assert.equal(new Set(data.observations.map(x => x.id)).size, data.observations.length);
  for (const row of data.observations) {
    assert.ok(sources.has(row.sourceId));
    assert.match(row.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(row.quality === 'estimated' || row.quality === 'unavailable');
    assert.ok(row.flags.includes('grid_cell_not_station') || row.value === null);
  }
  assert.equal(data.observations.filter(x => x.date === '2024-06-20').length, 12);
});
