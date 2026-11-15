import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { censusObservations, createDemand, estimateDomesticDemand, loadDemand } from '../public/aqua-demand.mjs';

const data = JSON.parse(await readFile(new URL('../public/data/demand/population.json', import.meta.url), 'utf8'));
const mount = () => {
  const dom = new JSDOM('<main id="demand-module"></main>');
  const element = dom.window.document.querySelector('main');
  return { dom, element, module: createDemand(element, { data }) };
};

test('domestic demand preserves litre and hm3 dimensional conversion exactly', () => {
  assert.deepEqual(estimateDomesticDemand(1000000, 100), { dailyLitres: 100000000, annualHm3: 36.5 });
  assert.deepEqual(estimateDomesticDemand(1142994, 100), { dailyLitres: 114299400, annualHm3: 41.719281 });
  assert.deepEqual(estimateDomesticDemand(2, 12.5), { dailyLitres: 25, annualHm3: 0.000009125 });
  assert.equal(estimateDomesticDemand(1142994, 200).annualHm3, 2 * estimateDomesticDemand(1142994, 100).annualHm3);
});

test('missing, invalid and overflowing assumptions never become zero consumption', () => {
  for (const value of [null, undefined, '', '100', NaN, Infinity, -1, 0, Number.MAX_VALUE]) assert.equal(estimateDomesticDemand(1142994, value), null);
  for (const value of [null, undefined, '', '1142994', NaN, Infinity, -1, 0, 1.5]) assert.equal(estimateDomesticDemand(value, 100), null);
});

test('population provenance retains municipality totals and actual censuses only', () => {
  assert.equal(data.geography.id, '19039');
  assert.equal(data.geography.level, 'municipality');
  assert.deepEqual(censusObservations(data).map(row => [row.year, row.population]), [[1990, 1069238], [2000, 1110997], [2010, 1135550], [2020, 1142994]]);
  for (const row of data.observations) {
    const source = data.sources.find(item => item.id === row.sourceId);
    assert.equal(new URL(source.url).hostname, 'www.inegi.org.mx');
    assert.ok(source.locator);
    assert.equal(row.geographyId, data.geography.id);
  }
  assert.match(data.scenario.defaultBasis, /no es consumo medido/);
  assert.equal(data.scenario.litresPerCubicHectometre, 1e9);
  assert.equal(data.scenario.yearLengthDays, 365);
});

test('wrong geography, unavailable sources and ambiguous years are excluded', () => {
  const first = data.observations[0];
  const candidate = { ...data, observations: [first, ...[
    { ...first, year: 1995, population: null },
    { ...first, year: 2001, geographyId: '19000' },
    { ...first, year: 2005, kind: 'estimated' },
    { ...first, year: 2009, sourceId: 'missing' },
    { ...first, year: 2011, unit: 'millions' },
    { ...first, year: 2015 }, { ...first, year: 2015, population: 9999 }
  ]] };
  assert.deepEqual(censusObservations(candidate), [first]);
  assert.throws(() => createDemand(new JSDOM('<main></main>').window.document.querySelector('main'), { data: { ...data, observations: [] } }), /No verified/);
});

test('default UI selects latest included census and shows only actual observed points', () => {
  const { element, module } = mount();
  assert.deepEqual(module.getState(), { year: 2020, rate: 100, view: 'population' });
  assert.deepEqual([...element.querySelectorAll('select option')].map(option => Number(option.value)), [1990, 2000, 2010, 2020]);
  assert.equal(element.querySelectorAll('svg').length, 1);
  assert.equal(element.querySelectorAll('[data-census-year]').length, 4);
  assert.equal(element.querySelectorAll('svg path, svg polyline').length, 0);
  assert.match(element.querySelector('[data-demand="population-label"]').textContent, /2020/);
  assert.equal(element.querySelector('[data-demand="population"]').textContent, '1,142,994');
  assert.equal(element.querySelector('[data-demand="annual"]').textContent, '41.72 hm³/año');
  assert.match(element.querySelector('[data-demand="daily"]').textContent, /114,299,400 litros/);
  assert.match(element.querySelector('[data-demand="source"] a').href, /ResultCenso2020_NL/);
  assert.equal(element.querySelector('details').open, false);
  assert.match(element.textContent, /no equivale a toda la zona metropolitana ni al rectángulo/);
  assert.match(element.textContent, /no indica si habrá suficiente agua/);
});

test('editable rate recalculates all census scenarios without rewriting population or inventing years', () => {
  const { dom, element, module } = mount();
  const input = element.querySelector('[data-demand="rate"]');
  input.value = '150'; input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  element.querySelector('[data-demand-view="demand"]').click();
  assert.equal(module.getState().rate, 150);
  assert.equal(element.querySelector('[data-demand="annual"]').textContent, '62.58 hm³/año');
  const points = [...element.querySelectorAll('[data-census-year]')];
  assert.equal(points.length, 4);
  for (const point of points) {
    const row = data.observations.find(item => item.year === Number(point.dataset.censusYear));
    assert.equal(Number(point.dataset.value), row.population * 150 * 365 / 1e9);
  }
  assert.match(element.querySelector('[data-demand="chart-note"]').textContent, /no registros históricos de consumo/);
  assert.equal(element.querySelectorAll('svg').length, 1);
  assert.equal(element.querySelectorAll('svg path, svg polyline').length, 0);
});

test('invalid blank rate leaves censuses usable and never shows a zero-valued demand series', () => {
  const { dom, element, module } = mount();
  element.querySelector('[data-demand-view="demand"]').click();
  const input = element.querySelector('[data-demand="rate"]');
  input.focus(); input.value = ''; input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(module.getState().rate, null);
  assert.equal(element.ownerDocument.activeElement, input);
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(element.querySelectorAll('[data-census-year]').length, 0);
  assert.equal(element.querySelector('[data-demand="annual"]').textContent, 'Sin cálculo');
  assert.match(element.querySelector('#demand-rate-error').textContent, /mayor que cero/);
  element.querySelector('[data-demand-view="population"]').click();
  assert.equal(element.querySelectorAll('[data-census-year]').length, 4);
  input.value = '100'; input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(input.getAttribute('aria-invalid'), 'false');
  assert.equal(element.querySelector('[data-demand="annual"]').textContent, '41.72 hm³/año');
});

test('census selection works by menu and keyboard and updates actual source year', () => {
  const { dom, element, module } = mount();
  const select = element.querySelector('[data-demand="year"]');
  select.value = '2000'; select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  assert.equal(module.getState().year, 2000);
  assert.equal(element.querySelector('[data-demand="population"]').textContent, '1,110,997');
  assert.match(element.querySelector('[data-demand="source"] a').href, /CPyV2000_NL_Poblacion/);
  const point = element.querySelector('[data-census-year="2010"]');
  point.focus(); point.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(module.getState().year, 2010);
  assert.equal(select.value, '2010');
  assert.equal(element.ownerDocument.activeElement.dataset.censusYear, '2010');
  assert.equal(element.querySelector('[data-census-year="2010"]').getAttribute('aria-pressed'), 'true');
});

test('census fetch failure exposes retry and recovers without fabricated metrics', async () => {
  const dom = new JSDOM('<main></main>');
  const element = dom.window.document.querySelector('main');
  let requests = 0;
  const fetcher = async url => {
    assert.equal(url, '/data/demand/population.json');
    requests++;
    return requests === 1 ? { ok: false } : { ok: true, json: async () => data };
  };
  assert.equal(await loadDemand(element, fetcher), null);
  assert.match(element.textContent, /No pudimos cargar/);
  assert.equal(element.querySelectorAll('[data-demand="annual"]').length, 0);
  element.querySelector('button').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests, 2);
  assert.equal(element.querySelector('[data-demand="population"]').textContent, '1,142,994');
});
