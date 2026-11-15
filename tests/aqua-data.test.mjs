import test from 'node:test';
import assert from 'node:assert/strict';
import { timestamp, labelDate, latestAt, latestLayerAt, combinedStorage, timelineDates, safeUrl } from '../public/aqua-data.mjs';
const records = ['cerro-prieto', 'la-boca', 'el-cuchillo'].map((areaId, i) => ({ areaId, date: '2022-07', granularity: 'month', variable: 'storage', value: i + 1, unit: 'hm3', quality: 'observed', sourceId: 'official' }));
test('monthly intervals order at month end while display retains monthly precision', () => {
  assert.equal(timestamp('2022-02'), Date.UTC(2022, 1, 28));
  assert.equal(timestamp('2024-02'), Date.UTC(2024, 1, 29));
  assert.equal(timestamp('2020'), Date.UTC(2020, 11, 31));
  assert.doesNotMatch(labelDate('2022-07'), /31|30|1 de/);
});
test('combined storage only sums three unambiguous records of the same period and unit', () => {
  assert.equal(combinedStorage(records)[0].value, 6);
  assert.equal(combinedStorage(records.slice(1))[0].value, null);
  assert.equal(combinedStorage([...records, records[0]])[0].value, null);
  assert.equal(combinedStorage(records.map((o, i) => i === 1 ? { ...o, date: '2022-07-31' } : o)).every(o => o.value === null), true);
  assert.equal(combinedStorage(records.map((o, i) => i === 1 ? { ...o, unit: 'km2' } : o))[0].value, null);
  assert.equal(combinedStorage(records.map((o, i) => i === 1 ? { ...o, quality: 'estimated' } : o))[0].quality, 'estimated');
});
test('latest selection never silently replaces a failed or missing observation with an older good value', () => {
  const input = [...records, { ...records[0], date: '2022-08', value: null, quality: 'failed_quality' }];
  assert.equal(latestAt(input, 'cerro-prieto', 'storage', '2022-09').value, null);
  assert.equal(latestAt(input, 'cerro-prieto', 'storage', '2022-07-20'), null);
});
test('timeline preserves real dates and reporting precision, with no invented daily records', () => {
  assert.deepEqual(timelineDates({ observations: [{ date: '2022-07-20' }] }, { observations: records }, { observations: [{ date: '2020' }] }), ['2020', '2022-07-20', '2022-07']);
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('/data/sar/mask.geojson'), '/data/sar/mask.geojson');
});
test('a selected published calendar day includes same-day SAR while exact timestamps remain exact', () => {
  const o = { areaId: 'la-boca', variable: 'surface_water_area', date: '2022-01-09T00:42:00Z', value: 2 };
  assert.equal(latestAt([o], 'la-boca', 'surface_water_area', '2022-01-09'), o);
  assert.equal(latestAt([o], 'la-boca', 'surface_water_area', '2022-01-09T00:40:00Z'), null);
  assert.equal(latestAt([o], 'la-boca', 'surface_water_area', '2022-01-08'), null);
});
test('monthly/yearly selections include the complete reporting interval without inventing a daily date', () => {
  const layer = { areaId: 'la-boca', date: '2022-12-31T23:00:00Z' };
  assert.equal(latestLayerAt([layer], 'la-boca', '2022'), layer);
  assert.equal(latestLayerAt([layer], 'la-boca', '2022-12'), layer);
  assert.equal(latestLayerAt([layer], 'la-boca', '2022-12-30'), null);
});
