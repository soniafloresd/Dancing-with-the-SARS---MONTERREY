import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarYears, calendarMonths, effectiveDate, availableDays, coverageState } from '../public/aqua-temporal.mjs';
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
