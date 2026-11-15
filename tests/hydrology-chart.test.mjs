import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { chartRangeRows, chartSegments, chartYearDomain, chartGapIntervals, chartAvailability, reportedFillPercentage, createStorageChart } from '../public/aqua-chart.mjs';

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

test('year and preset availability comes only from valid official records of visible series', () => {
  const rows = [
    row('1995-01-01', 99, { quality: 'failed_quality' }), row('2015-01-01', null),
    row('2016-01-01', 12, { quality: 'processed_unvalidated' }), row('2017-01-01', 12, { quality: undefined }),
    row('2018-01-01', 12, { unit: 'km2' }), row('2019-01-01', 12, { variable: 'rain' }),
    row('2020-01-01', 0), row('2022-08', 7),
    row('2024-06-16', 20, { quality: 'estimated', areaId: 'la-boca' }),
    row('2025-01-01', NaN), row('invalid-date', 25),
  ];
  assert.deepEqual(chartAvailability(rows, ['cerro-prieto'], new Date('2026-11-15')), { years: [2022, 2020], ranges: ['2022', 'archive'] });
  assert.deepEqual(chartAvailability(rows, ['la-boca'], new Date('2026-11-15')), { years: [2024], ranges: ['alberto', 'archive'] });
  assert.deepEqual(chartAvailability(rows, [], new Date('2026-11-15')), { years: [], ranges: [] });
});

test('annual windows keep Jan-Dec boundaries and stop the current year at the consultation time', () => {
  const now = new Date('2026-05-15T12:00:00Z');
  assert.deepEqual(chartYearDomain(2024, now), { min: Date.parse('2024-01-01T00:00:00Z'), max: Date.parse('2024-12-31T23:59:59.999Z') });
  assert.equal(chartYearDomain(2026, now).max, now.getTime());
  assert.throws(() => chartYearDomain(2027, now), /Unsupported chart year/);
  const rows = [row('2025-12-31'), row('2026-04'), row('2026-05-01'), row('2026-06-01'), row('2026-05', 9)];
  assert.deepEqual(chartRangeRows(rows, 'year', 2026, now).map(item => item.date), ['2026-04', '2026-05-01']);
});

test('gap shading reflects absent observations and never turns unavailable values into observations', () => {
  const min = Date.parse('2024-01-01'), max = Date.parse('2024-12-31');
  const rows = [row('2024-01-10'), row('2024-01-20'), row('2024-03-01', null, { quality: 'unavailable' }), row('2024-08-01')];
  assert.deepEqual(chartGapIntervals(rows, min, max), [
    { start: Date.parse('2024-01-20'), end: Date.parse('2024-08-01') },
    { start: Date.parse('2024-08-01'), end: max },
  ]);
  assert.deepEqual(chartGapIntervals([], min, max), [{ start: min, end: max }]);
  assert.deepEqual(chartGapIntervals([row('2024-01-01'), row('2024-02-01')], min, Date.parse('2024-02-15')), []);
});

test('fill percentages require explicit source reporting and are never aggregated across reservoirs', () => {
  const published = row('2025-01', 30, { fillPercentage: 0, fillPercentageUnit: '%', flags: ['reported_fill_percentage_not_derived'] });
  assert.equal(reportedFillPercentage(published), 0, 'a published zero must remain zero');
  assert.equal(reportedFillPercentage({ ...published, fillPercentage: 105.2 }), 105.2, 'preserve the published percentage without inventing a cap');
  assert.equal(reportedFillPercentage({ ...published, flags: [] }), null);
  assert.equal(reportedFillPercentage({ ...published, areaId: 'combined' }), null);
  assert.equal(reportedFillPercentage(row('2025-01', 30, { capacity: 100 })), null, 'volume and a capacity-like field must not produce a percentage');
});

function chartFixture(t, observations, syncEcho = false) {
  const saved = new Map();
  const dom = new JSDOM('<div id="chart"></div>', { pretendToBeVisual: true });
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), ResizeObserver: undefined })) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const selections = [];
  const chart = createStorageChart(document.getElementById('chart'), { observations,
    sources: [{ id: 'fixture', title: 'Official fixture', url: 'https://example.org/source' }],
    onSelectDate(date) { selections.push(date); if (syncEcho) { chart.setDate(date); chart.setWindow(Number(date.slice(0, 4))); } },
  });
  t.after(() => {
    chart.destroy(); dom.window.close();
    for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  });
  return { chart, selections, query: selector => dom.window.document.querySelector(selector),
    all: selector => [...dom.window.document.querySelectorAll(selector)],
    click: selector => dom.window.document.querySelector(selector).click(),
    year(value) { const select = dom.window.document.querySelector('[data-chart-year]'); select.value = String(value); select.dispatchEvent(new dom.window.Event('change', { bubbles: true })); },
  };
}

test('a date without an exact observation clears the prior inspector and its source links', t => {
  const f = chartFixture(t, [row('2024-06-16', 17, { sourceId: 'fixture' }), row('2024-06-25', 30, { sourceId: 'fixture' })]);
  f.chart.setRange('alberto');
  f.chart.setDate('2024-06-16');
  assert.match(f.query('.aq-chart-inspect-value').textContent, /17/);
  assert.equal(f.all('.aq-chart-inspect-sources a').length, 1);
  f.chart.setDate('2024-06-20');
  assert.equal(f.query('.aq-chart-inspect-value'), null);
  assert.equal(f.all('.aq-chart-inspect-sources a').length, 0);
  assert.match(f.query('.aq-chart-inspect').textContent, /Sin observación exacta/);
  f.chart.setWindow(2020);
  f.chart.setDate('2020');
  assert.equal(f.all('.aq-chart-point').length, 2, 'an unavailable map year must retain the populated chart interval');
  assert.equal(f.query('[data-chart-range="alberto"]').getAttribute('aria-pressed'), 'true');
  assert.equal(f.query('.aq-chart-inspect-value'), null);
  assert.equal(f.all('[data-chart-year] option[value="2020"]').length, 0);
  assert.ok(Number(f.query('.aq-chart-plot svg').dataset.min) > Date.parse('2024-06-15'));
  const currentYear = new Date().getUTCFullYear();
  f.chart.setWindow(currentYear);
  f.chart.setDate(String(currentYear));
  assert.equal(f.query('.aq-chart-cursor').getAttribute('visibility'), 'hidden', 'a map date outside the observed interval must not be presented as an observation');
  assert.equal(f.all('.aq-chart-point').length, 2);
  assert.ok(Number(f.query('.aq-chart-plot svg').dataset.max) <= Date.now());
  assert.equal(f.selections.length, 0, 'programmatic APIs must not emit selection callbacks');
});

test('preset buttons sync their last real date without losing the interval to a calendar echo', t => {
  const f = chartFixture(t, [row('2021-10', 9), row('2022-09', 2, { quality: 'estimated' }), row('2024-06-16', 3), row('2024-06-25', 4)], true);
  f.chart.setWindow(2024);
  f.click('.aq-chart-ranges [data-chart-range="2022"]');
  assert.deepEqual(f.selections, ['2022-09']);
  assert.equal(f.all('.aq-chart-point').length, 2, 'the preset must retain its October 2021 record');
  assert.equal(f.query('[data-chart-range="2022"]').getAttribute('aria-pressed'), 'true');
  f.click('.aq-chart-ranges [data-chart-range="alberto"]');
  assert.equal(f.selections.at(-1), '2024-06-25');
  assert.equal(f.query('[data-chart-range="alberto"]').getAttribute('aria-pressed'), 'true');
  const count = f.selections.length;
  f.chart.setRange('archive');
  assert.equal(f.selections.length, count);
  f.year(2020);
  assert.equal(f.selections.length, count, 'a missing option must never emit a synthetic year selection');
  assert.equal(f.all('.aq-chart-point').length, 4);
  f.chart.setWindow(null);
  f.chart.setWindow(2024);
  assert.equal(f.query('[data-chart-year]').value, '2024');
  assert.equal(f.query('[data-chart-range="alberto"]').getAttribute('aria-pressed'), 'false');
});

test('the inspector and table display only reported percentages, with unavailable values left blank', t => {
  const f = chartFixture(t, [
    row('2025-01', 30, { fillPercentage: 23.4, fillPercentageUnit: '%', flags: ['reported_fill_percentage_not_derived'] }),
    row('2025-02', 40),
  ]);
  f.chart.setWindow(2025);
  f.chart.setDate('2025-01');
  assert.match(f.query('.aq-chart-published-fill').textContent, /23\.4/);
  assert.match(f.query('.aq-chart-inspect-sources').textContent, /transcrito del informe/);
  assert.equal(f.all('tbody tr')[0].children[4].textContent, '23.4');
  assert.equal(f.all('tbody tr')[1].children[4].textContent, '—');
  f.chart.setDate('2025-02');
  assert.equal(f.query('.aq-chart-published-fill'), null);
});

test('a populated annual storage view fits the real interval instead of drawing twelve empty months', t => {
  const f=chartFixture(t,[row('2024-06-16',17),row('2024-06-25',30),row('2024-12-01',null,{quality:'unavailable'})]);
  f.chart.setWindow(2024);
  const plot=f.query('.aq-chart-plot svg'),min=Number(plot.dataset.min),max=Number(plot.dataset.max);
  assert.ok(min<Date.parse('2024-06-16') && min>Date.parse('2024-06-15'));
  assert.ok(max>Date.parse('2024-06-25') && max<Date.parse('2024-06-26'));
  assert.equal(f.all('.aq-chart-point').length,2);
  assert.equal(f.all('.aq-chart-gap').length,0);
});

test('the year menu updates with visible series and preserves an available year when map dates have no records', t => {
  const f = chartFixture(t, [row('2022-08', 7), row('2024-06-16', 20, { areaId: 'la-boca' }), row('1995-01-01', 99, { quality: 'failed_quality' }), row('2015-01-01', null)]);
  const years = () => f.all('[data-chart-year] option').map(option => option.value).filter(Boolean);
  assert.deepEqual(years(), ['2024', '2022']);
  f.chart.setWindow(2024);
  f.chart.setWindow(1995);
  assert.equal(f.query('[data-chart-year]').value, '2024');
  assert.equal(f.all('.aq-chart-point').length, 1);
  f.click('[data-chart-series="la-boca"]');
  assert.deepEqual(years(), ['2022']);
  assert.equal(f.query('[data-chart-year]').value, '2022', 'hiding the only series with the active year selects a year that remains observed');
  assert.equal(f.query('[data-chart-range="alberto"]').hidden, true);
  assert.equal(f.query('[data-chart-range="alberto"]').disabled, true);
  f.chart.setWindow(2015);
  assert.equal(f.query('[data-chart-year]').value, '2022');
  assert.equal(f.all('.aq-chart-point').length, 1);
  f.click('[data-chart-series="cerro-prieto"]');
  assert.deepEqual(years(), []);
  assert.equal(f.all('.aq-chart-plot svg').length, 0, 'hiding all valid data must not restore an empty calendar plot');
  f.click('[data-chart-series="cerro-prieto"]');
  assert.equal(f.query('[data-chart-year]').value, '2022', 'restoring the series keeps the prior available year');
  assert.equal(f.all('.aq-chart-point').length, 1);
  assert.equal(f.selections.length, 0, 'programmatic window changes and legend toggles must not manufacture date callbacks');
});

test('unavailable presets cannot empty the chart and selections never use the latest hidden series date', t => {
  const f = chartFixture(t, [row('2022-08', 7), row('2022-09', 99, { areaId: 'el-cuchillo' }), row('2024-06-16', 80, { areaId: 'el-cuchillo' })]);
  f.click('[data-chart-series="el-cuchillo"]');
  f.click('.aq-chart-ranges [data-chart-range="2022"]');
  assert.deepEqual(f.selections, ['2022-08']);
  f.chart.setRange('alberto');
  f.click('.aq-chart-ranges [data-chart-range="alberto"]');
  assert.deepEqual(f.selections, ['2022-08']);
  assert.equal(f.all('.aq-chart-point').length, 1);
  assert.equal(f.query('[data-chart-range="2022"]').getAttribute('aria-pressed'), 'true');
  f.year(2022);
  assert.equal(f.selections.at(-1), '2022-08');
  assert.match(f.query('.aq-chart-inspect').textContent, /no especifica el día/);
});

test('no visible official data disables years and removes empty presets without inventing zeros', t => {
  const f = chartFixture(t, [row('2022-08', 0), row('2024-06-16', 99, { areaId: 'la-boca', quality: 'failed_quality' })]);
  assert.equal(f.all('.aq-chart-point').length, 1, 'a published zero is an observation');
  f.click('[data-chart-series="cerro-prieto"]');
  assert.equal(f.query('[data-chart-year]').disabled, true);
  assert.deepEqual(f.all('[data-chart-year] option').map(option => option.value).filter(Boolean), []);
  assert.ok(f.all('.aq-chart-ranges button').every(button => button.hidden && button.disabled));
  assert.equal(f.all('.aq-chart-point').length, 0);
  assert.equal(f.all('.aq-chart-grid').length, 0);
  assert.equal(f.all('.aq-chart-plot svg').length, 0);
  assert.equal(f.all('.aq-chart-date-status [data-chart-range="archive"]').length, 0);
  f.chart.setWindow(2024);
  assert.equal(f.all('.aq-chart-point').length, 0);
  f.click('[data-chart-series="cerro-prieto"]');
  assert.equal(f.query('[data-chart-year]').disabled, false);
  assert.deepEqual(f.all('[data-chart-year] option').map(option => option.value).filter(Boolean), ['2022']);
  assert.equal(f.all('.aq-chart-point').length, 1);
});
