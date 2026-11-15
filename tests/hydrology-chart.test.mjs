import test from 'node:test';
import assert from 'node:assert/strict';
import { chartRangeRows, chartSegments } from '../public/aqua-chart.mjs';

const row = (date, value = 10, extras = {}) => ({ date, value, areaId: 'cerro-prieto', variable: 'storage', unit: 'hm3', granularity: date.length === 7 ? 'month' : 'day', quality: 'observed', ...extras });

test('chart never bridges missing values or gaps longer than 45 days', () => {
  assert.deepEqual(chartSegments([row('2022-01', 1), row('2022-02', null), row('2022-03', 3), row('2022-06', 4)]).map(s => s.map(x => x.date)), [['2022-01'], ['2022-03'], ['2022-06']]);
});

test('monthly and daily chart records are kept in separate line segments', () => {
  const segments = chartSegments([row('2024-06-16'), row('2024-06'), row('2024-06-25'), row('2024-07')]);
  assert.deepEqual(segments.map(s => s.map(x => x.date)), [['2024-06-16', '2024-06-25'], ['2024-06', '2024-07']]);
});

test('Alberto range compares exact daily records; unknown monthly dates stay in archive', () => {
  const rows = [row('2024-06'), row('2024-06-16'), row('2024-06-25'), row('2024-08-01')];
  assert.deepEqual(chartRangeRows(rows, 'alberto').map(x => x.date), ['2024-06-16', '2024-06-25']);
  assert.equal(chartRangeRows(rows, 'archive').length, 4);
});

test('2022 story preserves reported months and official estimates without inserting dates', () => {
  const rows = [row('2021-10'), row('2022-01-09'), row('2022-08'), row('2022-09', 43.8, { quality: 'estimated' }), row('2022-10')];
  assert.deepEqual(chartRangeRows(rows, '2022').map(x => x.date), ['2021-10', '2022-08', '2022-09']);
});
