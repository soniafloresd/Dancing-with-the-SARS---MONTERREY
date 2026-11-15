import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarYears, calendarMonths, effectiveDate, availableDays, coverageState, radarAt, radarLayerAt, radarAbsenceMessage } from '../public/aqua-temporal.mjs';
test('every calendar year is selectable without adding observations', () => {
  const years = calendarYears('2026-11-15'); assert.equal(years.length, 52);
  assert.equal(years[0], '1975'); assert.equal(years.at(-1), '2026'); assert.ok(years.includes('1976'));
  assert.equal(calendarMonths('2026', '2026-11-15').length, 11);
  assert.equal(calendarMonths('1981', '2026-11-15').length, 12);
  assert.equal(effectiveDate('2026', '2026-11-15'), '2026-11-15');
});
test('daily navigation only exposes real dates and held/rejected observations remain explicit', () => {
  const rows = [{date:'2025-07-03T12:00:00Z', quality:'processed_unvalidated'}, {date:'2025-07-03T13:00:00Z'}, {date:'2025-07'}];
  assert.deepEqual(availableDays(rows, '2025'), ['2025-07-03']);
  assert.equal(coverageState(rows[0], '2026').status, 'held');
  assert.equal(coverageState(rows[0], '2025').status, 'in_period');
  assert.equal(coverageState(rows[0], '2024').status, 'unavailable');
  assert.equal(coverageState({...rows[0], quality:'failed_quality'}, '2026').status, 'rejected');
});
test('radar selection never carries acquisitions into empty years or draws a future acquisition', () => {
  const row = (date, value = 2, quality = 'processed_unvalidated') => ({areaId:'la-boca', variable:'surface_water_area', date, value, quality});
  const rows = [row('2015-11-18T12:00:00Z'), row('2018-07-17T12:00:00Z'), row('2022-01-09T12:00:00Z'), row('2022-07-20T12:00:00Z',null,'failed_quality')];
  assert.equal(radarAt(rows,'la-boca','1995'),null);
  assert.equal(radarAt(rows,'la-boca','2016'),null);
  assert.equal(radarAt(rows,'la-boca','2018-01'),null);
  assert.equal(radarAt(rows,'la-boca','2022-01-09'),rows[2]);
  assert.equal(radarAt(rows,'la-boca','2022-02'),rows[2], 'retention within the same year keeps the original date');
  assert.equal(radarAt(rows,'la-boca','2022'),rows[3], 'quality rejection must not silently select an older accepted mask');
  assert.equal(radarAt(rows,'cerro-prieto','2022'),null);
  assert.equal(radarLayerAt(rows,'la-boca','2016'),null);
  assert.equal(radarLayerAt(rows,'la-boca','2018'),rows[1]);
  assert.equal(radarAbsenceMessage(rows,'la-boca','1995'),'No tenemos una observación radar para este año.');
  assert.equal(radarAbsenceMessage(rows,'la-boca','2018-01'),'No tenemos una observación radar anterior a esta fecha en este año.');
});
