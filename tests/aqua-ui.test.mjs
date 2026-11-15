import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { createStorageChart } from '../public/aqua-chart.mjs';
import { combinedStorage, labelDate, latestAt, number, qualityLabel, timestamp } from '../public/aqua-data.mjs';
import { RESERVOIRS } from '../src/config.mjs';

// DOM integration only: jsdom does not verify layout, map rendering, or browser accessibility.
// Published fixtures and application code are real; network, animation, and time are boundaries.
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const [storage, sar, urban, nisar, html, weather, forecast] = await Promise.all([
  readJson('../public/data/hydrology/storage.json'),
  readJson('../public/data/sar/index.json'),
  readJson('../public/data/urban/index.json'),
  readJson('../public/data/sar/nisar-browse.json'),
  readFile(new URL('../public/aqua.html', import.meta.url), 'utf8'),
  readJson('../public/data/hydrology/weather.json'),
  readJson('../public/data/forecast/index.json'),
]);
const observations = [...storage.observations, ...combinedStorage(storage.observations)];

function fixture(t, markup = '<main id="chart"></main>') {
  const errors = [], saved = new Map();
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  // No runScripts/resources option: external scripts, styles, and images never load.
  const dom = new JSDOM(markup, { url: 'http://localhost/', pretendToBeVisual: true, virtualConsole });
  const { window } = dom;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const replace = (key, value) => {
    if (!saved.has(key)) saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  };
  replace('window', window);
  replace('document', window.document);
  replace('requestAnimationFrame', window.requestAnimationFrame.bind(window));
  replace('cancelAnimationFrame', window.cancelAnimationFrame.bind(window));
  replace('ResizeObserver', undefined);
  t.after(() => {
    window.dispatchEvent(new window.Event('pagehide'));
    window.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    assert.deepEqual(errors, [], 'application event handlers must not throw in the DOM');
  });
  const query = selector => window.document.querySelector(selector);
  const all = selector => [...window.document.querySelectorAll(selector)];
  const event = (element, type) => element.dispatchEvent(new window.Event(type, { bubbles: true }));
  const click = element => element.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const key = (element, value) => element.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
  return { window, replace, query, all, event, click, key };
}

function chartFixture(t, overrides = {}) {
  const dom = fixture(t);
  const selections = [];
  const chart = createStorageChart(dom.query('#chart'), {
    observations, sources: storage.sources, reservoirs: RESERVOIRS,
    onSelectDate: date => selections.push(date), ...overrides,
  });
  // after hooks run in registration order; close the chart before DOM teardown.
  const destroy = () => chart.destroy();
  return { ...dom, chart, selections, destroy };
}

test('storage chart exposes the real monthly records, official estimates, and independent series toggles', t => {
  const f = chartFixture(t);
  try {
    assert.equal(f.all('.aq-chart-point').length, 48);
    assert.equal(f.all('tbody tr').length, 48);
    assert.equal(f.all('.aq-chart-point.is-estimate').length, 4);
    assert.equal(f.query('[data-chart-range="2022"]').getAttribute('aria-pressed'), 'true');
    assert.match(f.query('table caption').textContent, /millón de metros cúbicos/);
    assert.match(f.query('.aq-chart-gap-note').textContent, /huecos.*sin datos/);
    assert.ok(f.all('.aq-chart-point').every(point => point.getAttribute('role') === 'button' && point.getAttribute('tabindex') === '0'));
    assert.ok(f.all('tbody tr').every(row => /mensual/.test(row.textContent)));

    f.click(f.query('[data-chart-series="combined"]'));
    assert.equal(f.query('[data-chart-series="combined"]').getAttribute('aria-pressed'), 'false');
    assert.equal(f.all('.aq-chart-point').length, 36);
    assert.equal(f.all('tbody tr').length, 36);
    for (const id of ['cerro-prieto', 'la-boca', 'el-cuchillo']) f.click(f.query(`[data-chart-series="${id}"]`));
    assert.equal(f.all('.aq-chart-point').length, 0);
    assert.match(f.query('.aq-chart-empty').textContent, /Elige una presa/);
    assert.equal(f.query('table'), null);
    f.click(f.query('[data-chart-series="combined"]'));
    assert.equal(f.all('.aq-chart-point').length, 12);
    assert.equal(f.all('tbody tr').length, 12);
    assert.ok(f.all('tbody a').every(link => link.rel.includes('noopener') && /^https?:/.test(link.href)));
  } finally { f.destroy(); }
  assert.equal(f.query('.aq-storage-chart'), null);
});

test('Alberto dates, combined volume, cursor, keyboard and accessible table select exact published dates', t => {
  const f = chartFixture(t);
  try {
    f.click(f.query('[data-chart-range="alberto"]'));
    assert.equal(f.all('.aq-chart-point').length, 8);
    assert.equal(f.all('tbody tr').length, 8);
    assert.match(f.query('.aq-chart-story').textContent, /no representa mediciones de los días intermedios/);
    f.chart.setDate('2024-06-25');
    assert.equal(f.query('.aq-chart-cursor').getAttribute('visibility'), 'visible');
    assert.equal(f.all('.aq-chart-point.is-selected').length, 4);
    assert.equal(f.query('.aq-chart-inspect-name').textContent, 'Las tres presas');
    assert.match(f.query('.aq-chart-inspect-value strong').textContent, new RegExp(number(1157.19, 3).replace('.', '\\.')));
    const source = storage.sources.find(item => item.id === 'conagua-smn-cyclones-2024');
    assert.ok(f.all('.aq-chart-inspect-sources a').some(link => link.href === source.url));

    const first = f.query('g.aq-chart-point');
    f.key(first, 'Enter');
    f.key(first, ' ');
    assert.deepEqual(f.selections, ['2024-06-25', '2024-06-16', '2024-06-16']);
    first.focus();
    f.key(first, 'ArrowRight');
    assert.equal(f.window.document.activeElement, f.all('g.aq-chart-point')[1]);
    f.click(f.all('tbody button').at(-1));
    assert.equal(f.selections.at(-1), '2024-06-25');

    f.chart.setDate('2026-10-12');
    assert.equal(f.query('.aq-chart-cursor').getAttribute('visibility'), 'hidden');
    assert.match(f.query('.aq-chart-date-status').textContent, /Fuera de este período/);
    f.click(f.query('.aq-chart-date-status [data-chart-range="archive"]'));
    assert.equal(f.all('tbody tr').length, observations.length);
    assert.equal(f.query('.aq-chart-cursor').getAttribute('visibility'), 'visible');
    f.chart.setRange('2022');
    f.chart.setDate('2022-09');
    assert.equal(f.query('.aq-chart-quality').textContent, qualityLabel('estimated'));
    assert.match(f.query('.aq-chart-inspect-sources').textContent, /no especifica el día/);
    f.chart.setRange('all');
    assert.equal(f.query('.aq-chart-ranges [data-chart-range="archive"]').getAttribute('aria-pressed'), 'true');
    assert.throws(() => f.chart.setRange('invented'), /Unknown storage chart range/);
  } finally { f.destroy(); }
});

test('rendered storage lines break at unavailable records and long gaps, retaining nulls in the table', t => {
  const row = (date, value, quality = 'observed') => ({ date, value, quality, areaId: 'cerro-prieto', variable: 'storage', unit: 'hm3', sourceId: 'fixture' });
  const f = chartFixture(t, {
    observations: [row('2024-01-01', 1), row('2024-01-02', null, 'unavailable'), row('2024-01-03', 3), row('2024-04-01', 4), row('2024-04-02', 5, 'estimated')],
    sources: [{ id: 'fixture', title: '<script>unsafe</script>', url: 'javascript:alert(1)' }],
  });
  try {
    f.chart.setRange('all');
    assert.equal(f.all('.aq-chart-point').length, 4);
    assert.equal(f.all('tbody tr').length, 5);
    assert.equal(f.all('.aq-chart-line').length, 1, 'only the two adjacent April observations can be connected');
    assert.ok(f.query('.aq-chart-line').classList.contains('is-estimate'));
    assert.equal(f.all('tbody tr')[1].children[2].textContent, '—');
    assert.match(f.all('tbody tr')[1].textContent, /No disponible/);
    assert.equal(f.all('script, a[href^="javascript:"]').length, 0);
    assert.match(f.query('tbody').textContent, /<script>unsafe<\/script>/);
    f.click(f.all('tbody button')[1]);
    assert.equal(f.selections.at(-1), '2024-01-02', 'a missing record remains selectable without inventing its value');
    assert.equal(f.all('.aq-chart-point.is-selected').length, 0);
  } finally { f.destroy(); }
});

let controllerInstance = 0;
async function controllerFixture(t) {
  const f = fixture(t, html);
  const requests = [], timers = new Map();
  let nextTimer = 0;
  const responses = new Map([
    ['/api/reservoirs', RESERVOIRS], ['/data/hydrology/storage.json', storage],
    ['/data/sar/index.json', sar], ['/data/urban/index.json', urban],
    ['/data/sar/nisar-browse.json', nisar],
    ['/data/hydrology/weather.json', weather], ['/data/forecast/index.json', forecast],
  ]);
  f.replace('fetch', async path => {
    requests.push(path);
    assert.ok(responses.has(path), `unexpected network request: ${path}`);
    return new Response(JSON.stringify(responses.get(path)), { headers: { 'Content-Type': 'application/json' } });
  });
  f.replace('setInterval', (callback, delay) => { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; });
  f.replace('clearInterval', id => timers.delete(id));
  // Deliberately no window.L: verify the advertised chart/data fallback when Leaflet fails.
  await import(`${new URL('../public/aqua.mjs', import.meta.url).href}?dom-test=${++controllerInstance}`);
  for (let i = 0; i < 50 && !f.query('#app-status').dataset.fullStatus && !/No se pudo iniciar/.test(f.query('#app-status').textContent); i++) await new Promise(setImmediate);
  assert.match(f.query('#app-status').dataset.fullStatus ?? '', /registros oficiales/);
  assert.equal(f.query('#app-status').classList.contains('error'), false);
  return { ...f, requests, timers };
}

test('controller keeps official chart, story navigation, provenance, and failed-quality states usable when the map cannot load', async t => {
  const f = await controllerFixture(t);
  assert.equal(f.query('#map-error').hidden, false);
  assert.match(f.query('#map-error').textContent, /Leaflet/);
  assert.equal(f.all('#reservoir-cards button').length, 3);
  assert.equal(f.query('#timeline-date').textContent, '2022', 'the opening period includes actual storage and weather');
  assert.equal(f.all('#storage-chart tbody tr').length, observations.filter(row=>row.date.startsWith('2022')).length);
  assert.equal(f.requests.length, 7);
  assert.ok(f.query('[data-forecast-control="horizon"]'), 'the real forecast module must initialize, not only its fallback');
  assert.match(f.query('#app-status').dataset.fullStatus, /3 vistas NISAR/);
  assert.match(f.query('#app-status').dataset.fullStatus, /NISAR RGB no produce métricas de agua/);
  const links = f.all('#source-list a');
  for (const source of [...storage.sources, ...sar.sources, ...urban.sources, ...nisar.sources]) {
    if (source.url) assert.ok(links.some(link => link.href === source.url), `missing source ${source.id}`);
  }
  assert.equal(f.query('#data-limitations').textContent, [...storage.warnings, ...urban.warnings].join(' '));

  f.click(f.query('#story-alberto'));
  assert.equal(f.query('#timeline-mode').value, 'all');
  assert.equal(f.query('#timeline-date').textContent, labelDate('2024-06-25'));
  assert.equal(f.all('#storage-chart .aq-chart-point').length, 8);
  assert.equal(f.query('[data-chart-range="alberto"]').getAttribute('aria-pressed'), 'true');
  f.click(f.query('#storage-chart tbody button'));
  assert.equal(f.query('#timeline-date').textContent, labelDate('2024-06-16'));
  assert.equal(f.query('#master-timeline').getAttribute('aria-valuetext'), labelDate('2024-06-16'));

  f.click(f.query('#story-urban'));
  assert.equal(f.query('#timeline-mode').value, 'urban');
  assert.equal(f.query('#layer-urban').checked, true);
  assert.match(f.query('#timeline-note').textContent, /Épocas nominales GHSL/);
  assert.match(f.query('#urban-story').textContent, /No equivale a superficie industrial ni demuestra causalidad/);
  assert.match(f.query('#map-label').textContent, /MONTERREY.*GHSL/);

  f.click(f.query('#story-crisis'));
  assert.equal(f.query('#timeline-mode').value, 'radar');
  assert.equal(f.query('[data-chart-range="2022"]').getAttribute('aria-pressed'), 'true');
  const failed = sar.observations.find(row => row.quality === 'failed_quality');
  assert.ok(failed, 'the real archive must retain its quality-rejected acquisition');
  f.click(f.query(`[data-area="${failed.areaId}"]`));
  const dates = [...new Set(sar.observations.map(row => row.date))].sort((a, b) => timestamp(a) - timestamp(b));
  f.query('#master-timeline').value = String(dates.indexOf(failed.date));
  f.event(f.query('#master-timeline'), 'input');
  assert.equal(f.query('#surface-value').textContent, '');
  assert.equal(f.query('#surface-value').closest('.area-metric').hidden, true);
  assert.equal(f.query('#surface-quality').textContent, qualityLabel('failed_quality'));
  assert.match(f.query('#layer-source').textContent, /la máscara y su área no se muestran como agua/);
  assert.match(f.query('#layer-source').textContent, /Resolución nativa: 20 × 22 m.*Espaciado de píxel: 10 m/);
});

test('global calendar selects every year and reports real held dates without retaining a stale inspector', async t => {
  const f = await controllerFixture(t);
  const year=f.query('#timeline-year');
  assert.equal(year.options[0].value,'1975');assert.equal(year.options[year.options.length-1].value,String(new Date().getUTCFullYear()));
  assert.ok([...year.options].some(option=>option.value==='1976'));
  f.click(f.query('#story-alberto'));
  year.value='1976';f.event(year,'change');
  assert.equal(f.query('#timeline-date').textContent,'1976');
  assert.match(f.query('#coverage-ledger').textContent,/1975/);
  assert.match(f.query('#map-observation-status').textContent,/Sin observación radar/);
  assert.equal(f.query('#storage-chart .aq-chart-inspect-value'),null);
  assert.match(f.query('#storage-chart').textContent,/Sin registros/);
  assert.equal(f.query('[data-forecast-mode="current"]').getAttribute('aria-pressed'),'true');
  const latestOfficial = latestAt(storage.observations.filter(row=>row.quality==='observed'),'la-boca','storage',new Date().toISOString().slice(0,10));
  assert.equal(f.query('[data-forecast-anchor]').textContent,labelDate(latestOfficial.date),'current analysis keeps the latest official base independently of a historical map year');
  year.value='2025';f.event(year,'change');
  assert.equal(f.query('#timeline-date').textContent,'2025');
  assert.match(f.query('#surface-date').textContent,/2025/);
  const mode=f.query('#timeline-mode');mode.value='months';f.event(mode,'change');
  assert.equal(Number(f.query('#master-timeline').max),11);
  f.query('#master-timeline').value='6';f.event(f.query('#master-timeline'),'input');
  assert.equal(f.query('#timeline-date').textContent,labelDate('2025-07'));
  assert.ok(f.query('#storage-chart .aq-chart-date-status').textContent.includes(labelDate('2025-07')));
  assert.match(f.query('#surface-date').textContent,/2025/);
});

test('empty SAR years expose a short recovery path without fabricated measurements or acquisition dates', async t => {
  const f = await controllerFixture(t), year = f.query('#timeline-year');
  for (const value of ['1995','2016','2019','2023']) {
    year.value = value; f.event(year,'change');
    assert.equal(f.query('#timeline-date').textContent,value);
    assert.equal(f.query('#surface-date').hidden,true);
    assert.equal(f.query('#surface-date').textContent,'');
    assert.equal(f.query('#surface-value').textContent,'');
    assert.equal(f.query('#surface-value').closest('.area-metric').hidden,true);
    assert.equal(f.query('#surface-quality').hidden,true);
    assert.equal(f.query('#surface-empty').textContent,'No tenemos una observación radar para este año.');
    assert.equal(f.query('#available-radar-dates').hidden,false);
    assert.equal(f.query('#compare-button').disabled,true);
    assert.equal(year.selectedOptions[0].dataset.radar,'false');
    assert.doesNotMatch(f.query('#map-observation-status').textContent,/2015|2018|2022/);
  }
  year.value='1995'; f.event(year,'change');
  assert.equal(year.selectedOptions[0].dataset.urban,'true');
  f.click(f.query('#available-radar-dates'));
  assert.equal(f.query('#radar-available-dates').hidden,false);
  const available = f.all('[data-radar-date]');
  assert.equal(available.length,sar.observations.filter(row=>row.areaId==='la-boca').length);
  assert.ok(available.every(button=>sar.observations.some(row=>row.areaId==='la-boca' && row.date===button.dataset.radarDate)));
  f.click(available.find(button=>button.dataset.radarDate.startsWith('2022-11-17')));
  assert.equal(f.query('#radar-available-dates').hidden,true);
  assert.equal(f.query('#surface-date').hidden,false);
  assert.match(f.query('#surface-date').textContent,/17 nov 2022/);
  assert.match(f.query('#surface-value').textContent,/km²/);
  assert.equal(f.query('#surface-empty').hidden,true);
});

test('basic map view controls preserve the selected year and independent urban evidence without SAR', async t => {
  const f=await controllerFixture(t), year=f.query('#timeline-year');
  year.value='1995'; f.event(year,'change');
  assert.equal(f.query('#surface-empty').hidden,false);
  f.click(f.query('#map-view-urban'));
  assert.equal(f.query('#timeline-date').textContent,'1995');
  assert.equal(f.query('#selected-name').textContent,'Monterrey');
  assert.equal(f.query('#surface-empty').hidden,true);
  assert.match(f.query('#surface-date').textContent,/1995/);
  assert.equal(f.query('#map-view-urban').getAttribute('aria-pressed'),'true');
  assert.equal(f.query('#layer-urban').checked,true);
  f.click(f.query('#map-view-water'));
  assert.equal(f.query('#timeline-date').textContent,'1995');
  assert.equal(f.query('#surface-empty').hidden,false);
  assert.equal(f.query('#surface-date').hidden,true);
  assert.equal(f.query('#layer-urban').checked,true,'returning to water never deletes independent GHSL evidence');
  assert.equal(f.query('#map-view-water').getAttribute('aria-pressed'),'true');
});

test('NISAR mode shows sourced daily RGB, retains each reservoir actual date, and never derives water quantities', async t => {
  const f = await controllerFixture(t);
  const mode = f.query('#timeline-mode'), timeline = f.query('#master-timeline');
  const dailyDates = [...new Set(nisar.layers.map(layer => layer.mosaicDate))].sort();
  const boca = nisar.layers.find(layer => layer.areaId === 'la-boca');
  const prieto = nisar.layers.find(layer => layer.areaId === 'cerro-prieto');
  assert.deepEqual(nisar.observations, [], 'RGB previews must not enter the scientific observation series');
  assert.equal(mode.querySelector('[value="nisar"]').disabled, false);
  mode.value = 'nisar';
  f.event(mode, 'change');
  assert.equal(Number(timeline.max), dailyDates.length - 1, 'a daily mosaic is one timeline day, despite multiple source timestamps');
  assert.equal(f.query('#timeline-date').textContent, labelDate(dailyDates.at(-1)));
  assert.equal(f.query('#layer-nisar').checked, true);
  assert.equal(f.query('#layer-nisar').disabled, false);
  assert.equal(f.query('#layer-water').disabled, true);
  assert.equal(f.query('#layer-radar').disabled, true);
  assert.equal(f.query('#compare-button').disabled, true);
  assert.equal(f.query('#compare-controls').hidden, true);
  assert.equal(f.query('#surface-title').textContent, 'NISAR · vista previa oficial');
  assert.match(f.query('#surface-value').textContent, /GCOV\s*RGB/);
  assert.doesNotMatch(f.query('#surface-value').textContent, /km²|hm³|\d/);
  assert.match(f.query('#surface-quality').textContent, /sin área derivada/);
  assert.equal(f.query('#surface-date').textContent, `Fecha efectiva: ${labelDate(boca.date)} · UTC`);
  assert.ok(f.all('#layer-source a').some(link => link.getAttribute('href') === boca.metadata));
  assert.match(f.query('#layer-source').textContent, /no es una medición de retrodispersión ni una máscara de agua/);
  assert.match(f.query('#layer-source').textContent, /No estimamos área a partir de los colores/);

  f.click(f.query('[data-area="cerro-prieto"]'));
  assert.equal(f.query('#timeline-date').textContent, labelDate(dailyDates.at(-1)));
  assert.equal(f.query('#surface-date').textContent, `Fecha efectiva: ${labelDate(prieto.date)} · UTC`, 'retained imagery is labelled with its older actual date');
  assert.ok(f.all('#layer-source a').some(link => link.getAttribute('href') === prieto.metadata));
  assert.match(f.query('#timeline-note').textContent, /última vista anterior por presa/);

  f.click(f.query('[data-area="la-boca"]'));
  timeline.value = '0';
  f.event(timeline, 'input');
  assert.equal(f.query('#surface-value').textContent, '');
  assert.equal(f.query('#surface-date').textContent, '');
  assert.equal(f.query('#surface-date').hidden, true);
  assert.equal(f.all('#layer-source a').length, 0, 'a future La Boca mosaic is not substituted for the selected October day');
  timeline.value = timeline.max;
  f.event(timeline, 'input');
  f.query('#layer-nisar').checked = false;
  f.event(f.query('#layer-nisar'), 'change');
  assert.equal(f.query('#layer-nisar').checked, false);
  assert.equal(f.query('#layer-water').disabled, true, 'hiding RGB does not enable a different sensor implicitly');
  f.query('#layer-nisar').checked = true;
  f.event(f.query('#layer-nisar'), 'change');
  assert.match(f.query('#surface-value').textContent, /GCOV\s*RGB/);
  mode.value = 'radar';
  f.event(mode, 'change');
  assert.equal(f.query('#layer-nisar').disabled, true);
  assert.equal(f.query('#layer-nisar').checked, false);
  assert.equal(f.query('#layer-water').disabled, false);
  assert.equal(f.query('#layer-radar').disabled, false);
  assert.match(f.query('#surface-value').textContent, /km²/);
});

test('urban comparison uses genuine epochs and selecting a reservoir returns to its water context', async t => {
  const f = await controllerFixture(t);
  f.click(f.query('#story-urban'));
  assert.equal(f.query('#selected-name').textContent, 'Monterrey');
  assert.match(f.query('#surface-title').textContent, /construida/);
  assert.equal(f.query('#timeline-date').textContent, '2020');
  f.click(f.query('#compare-button'));
  assert.equal(f.query('#compare-controls').hidden, false);
  assert.deepEqual([...f.query('#before-date').options].map(option=>option.value), ['1975','1980','1985','1990','1995']);
  assert.match(f.query('#compare-explanation').textContent, /GHSL/);
  f.click(f.query('[data-area="cerro-prieto"]'));
  assert.equal(f.query('#timeline-mode').value, 'years');
  assert.equal(f.query('#timeline-date').textContent, '2020');
  assert.equal(f.query('#selected-name').textContent, 'Cerro Prieto');
  assert.equal(f.query('#compare-controls').hidden, true);
  assert.match(f.query('#surface-date').textContent, /2020/);
});

test('a freely requested day synchronizes the dashboard without adding a satellite observation', async t => {
  const f = await controllerFixture(t);
  const input = f.query('#requested-date');
  input.value = '2025-10-07'; f.event(input, 'change');
  assert.equal(f.query('#timeline-date').textContent, labelDate('2025-10-07'));
  assert.equal(f.query('#master-timeline').getAttribute('aria-valuetext'), labelDate('2025-10-07'));
  assert.ok(Number(f.query('#master-timeline').value) > 0);
  assert.match(f.query('#timeline-note').textContent, /una consulta no crea una observación/);
  assert.match(f.query('#surface-date').textContent, /16 jul 2025/);
  assert.match(f.query('#map-observation-status').textContent, /Última imagen real/);
  assert.ok(f.query('#storage-chart .aq-chart-date-status').textContent.includes(labelDate('2025-10-07')));
  assert.match(f.query('#multivariable-chart .multi-context').textContent, /2025/);
});

test('citizen controls preserve science while isolating the original radar from the map', async t => {
  const f = await controllerFixture(t);
  assert.equal(f.window.document.body.dataset.experience, 'basic');
  assert.equal(f.query('#layer-radar').checked, false);
  assert.equal(f.query('#radar-preview-image').hasAttribute('src'), false, 'closed radar preview does not load a raster');
  assert.match(f.query('#hero-storage-name').textContent, /La Boca/);
  assert.match(f.query('#hero-storage-date').textContent, /2022/);
  f.click(f.query('#experience-toggle'));
  assert.equal(f.window.document.body.dataset.experience, 'advanced');
  assert.equal(f.query('#experience-toggle').getAttribute('aria-pressed'), 'true');
  f.query('#radar-details').open = true; f.event(f.query('#radar-details'), 'toggle');
  assert.equal(f.query('#layer-radar').checked, true);
  assert.match(f.query('#radar-preview-image').getAttribute('src'), /la-boca.*radar\.png/);
  assert.match(f.query('#radar-preview-caption').textContent, /2022/);
  f.query('#radar-details').open = false; f.event(f.query('#radar-details'), 'toggle');
  assert.equal(f.query('#radar-preview-image').hidden, true);
  f.click(f.query('#latest-evidence'));
  assert.equal(f.query('#timeline-date').textContent, String(new Date().getUTCFullYear()));
  assert.match(f.query('#hero-storage-date').textContent, /2026/);
});

test('late radar load cannot reveal a future image after selecting a date without an acquisition', async t => {
  const f = await controllerFixture(t);
  const details = f.query('#radar-details'), year = f.query('#timeline-year');
  details.open = true; f.event(details, 'toggle');
  const original = latestAt(sar.observations, 'la-boca', 'surface_water_area', '2022');
  assert.ok(original?.assets?.radarImage);
  assert.equal(f.query('#radar-preview-image').getAttribute('src'), original.assets.radarImage);

  // Image requests are the boundary: jsdom never downloads/decodes a raster.
  // Dispatch the pending 2022 completion after the user has moved to 1975.
  year.value = '1975'; f.event(year, 'change');
  let image = f.query('#radar-preview-image');
  assert.equal(image.hidden, true);
  f.event(image, 'load');
  assert.equal(image.hidden, true, 'a late completion must not reveal the old 2022 radar in the 1975 query');
  assert.equal(image.hasAttribute('src'), false, 'a date without an acquisition clears the old image request');
  assert.equal(f.query('#radar-preview-empty').hidden, false);
  assert.match(f.query('#radar-preview-caption').textContent, /No se sustituye una adquisición ausente/);
  assert.equal(f.query('#radar-preview-link').hidden, true);

  // Returning to either real period must recover with that period's actual PNG
  // and acquisition date, rather than leaving the secondary view unusable.
  for (const value of ['2022', '2026', '2022']) {
    year.value = value; f.event(year, 'change');
    const row = latestAt(sar.observations, 'la-boca', 'surface_water_area', value);
    image = f.query('#radar-preview-image');
    assert.equal(image.getAttribute('src'), row.assets.radarImage);
    const png = await readFile(new URL(`../public${row.assets.radarImage}`, import.meta.url));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    Object.defineProperties(image, {
      complete: { configurable: true, get: () => true },
      naturalWidth: { configurable: true, get: () => png.readUInt32BE(16) },
      naturalHeight: { configurable: true, get: () => png.readUInt32BE(20) },
      currentSrc: { configurable: true, get: () => image.src },
    });
    f.event(image, 'load');
    assert.equal(image.hidden, false, `the valid ${value} image recovers after loading`);
    assert.equal(f.query('#radar-preview-empty').hidden, true);
    assert.ok(image.alt.includes(labelDate(row.date)));
    assert.ok(f.query('#radar-preview-caption').textContent.includes(labelDate(row.date)));
    assert.equal(f.query('#radar-preview-link').getAttribute('href'), row.assets.metadata);
  }
});

test('city context survives selecting an arbitrary calendar year and reports held authentic epochs', async t => {
  const f = await controllerFixture(t);
  f.click(f.query('#map-view-urban'));
  const year = f.query('#timeline-year'); year.value='1976'; f.event(year,'change');
  assert.equal(f.query('#selected-name').textContent, 'Monterrey');
  assert.equal(f.query('#timeline-date').textContent, '1976');
  assert.match(f.query('#surface-date').textContent, /1975/);
  assert.equal(f.query('#urban-layer-status').hidden, false);
  assert.match(f.query('#urban-layer-message').textContent, /No hay observación disponible.*1975/);
  f.query('#layer-urban').checked=false; f.event(f.query('#layer-urban'),'change');
  assert.match(f.query('#urban-layer-message').textContent, /desactivada/);
  f.click(f.query('#map-view-water'));
  assert.equal(f.query('#selected-name').textContent, 'La Boca');
});

test('forecast controls update contextual advice while preserving the selected user profile', async t => {
  const f = await controllerFixture(t);
  f.click(f.query('[data-advisory-profile="farmer"]'));
  const horizon = f.query('[data-forecast-control="horizon"]');
  horizon.value = '90'; f.event(horizon, 'change');
  const scenario = f.query('[data-forecast-control="scenario"]');
  scenario.value = 'historical_low'; f.event(scenario, 'change');
  assert.equal(f.query('[data-advisory-profile="farmer"]').getAttribute('aria-pressed'), 'true');
  assert.match(f.query('#advisory-module').textContent, /90 días/);
  assert.match(f.query('#advisory-module').textContent, /P25/);
  assert.ok(f.query('[data-advisory-card="irrigation-plan-review"]'));
  assert.match(f.query('[data-forecast-value]').textContent, /hm³/);
  f.click(f.query('[data-area="el-cuchillo"]'));
  assert.equal(f.query('[data-forecast-control="reservoir"]').value, 'el-cuchillo');
  assert.match(f.query('.aq-advisory-context').textContent, /El Cuchillo/);
  f.click(f.query('[data-advisory-profile="citizen"]'));
  assert.ok(f.query('[data-advisory-card="household-loss-review"]'));
});

test('selecting a focused reservoir card preserves keyboard focus after the cards rerender', async t => {
  const f = await controllerFixture(t);
  for (const id of ['cerro-prieto', 'el-cuchillo']) {
    const button = f.query(`[data-area="${id}"]`);
    button.focus();
    assert.equal(f.window.document.activeElement, button);
    // A native button activated by the keyboard dispatches click. jsdom does not
    // implement the browser's default Enter/Space activation, so dispatch it here.
    f.click(button);
    const selected = f.query(`[data-area="${id}"]`);
    assert.equal(selected.getAttribute('aria-pressed'), 'true');
    assert.equal(f.query('#selected-name').textContent, RESERVOIRS.find(area => area.id === id).name);
    assert.equal(f.window.document.activeElement, selected, 'focus must follow the selected card instead of falling back to body');
  }
});

test('monthly storage cards disclose the unknown measurement day and remove that note for exact daily records', async t => {
  const f = await controllerFixture(t);
  f.click(f.query('.aq-chart-ranges [data-chart-range="archive"]'));
  const monthlyButton = f.all('#storage-chart tbody button').find(button => button.textContent === labelDate('2024-06'));
  assert.ok(monthlyButton, 'the real archive contains the June 2024 monthly records');
  f.click(monthlyButton);
  assert.equal(f.query('#timeline-date').textContent, labelDate('2024-06'));
  for (const card of f.all('#reservoir-cards button')) {
    assert.match(card.querySelector('.card-date').textContent, /día no especificado/);
    assert.ok(card.querySelector('.card-date').textContent.includes(labelDate('2024-06')));
  }
  const cuchillo = f.query('[data-area="el-cuchillo"]');
  assert.ok(cuchillo.querySelector('.card-volume').textContent.includes(number(370.7)), 'the monthly value is preserved with its temporal limitation');

  f.click(f.query('#story-alberto'));
  for (const card of f.all('#reservoir-cards button')) {
    assert.doesNotMatch(card.querySelector('.card-date').textContent, /día no especificado/);
    assert.ok(card.querySelector('.card-date').textContent.includes(labelDate('2024-06-25')));
  }
  assert.ok(f.query('[data-area="el-cuchillo"] .card-volume').textContent.includes(number(947.68)), 'the exact CONAGUA observation retains its own value and date');
});

test('controller playback is deterministic, manual changes pause it, and before/after never offers future acquisitions', async t => {
  const f = await controllerFixture(t);
  const timeline = f.query('#master-timeline'), play = f.query('#play-button');
  f.click(play);
  assert.match(play.getAttribute('aria-label'), /^Pausar/);
  assert.equal(f.timers.size, 1);
  const first = [...f.timers.values()][0];
  assert.equal(first.delay, 2400);
  const previousIndex = Number(timeline.value);
  first.callback();
  assert.equal(Number(timeline.value), (previousIndex + 1) % (Number(timeline.max) + 1));
  f.query('#play-speed').value = '1200';
  f.event(f.query('#play-speed'), 'change');
  assert.equal(f.timers.size, 1);
  assert.equal([...f.timers.values()][0].delay, 1200);
  timeline.value = '0';
  f.event(timeline, 'input');
  assert.equal(f.timers.size, 0);
  assert.match(play.getAttribute('aria-label'), /^Reproducir/);
  assert.equal(f.query('#compare-button').disabled, true);
  assert.equal(f.query('#before-date').options.length, 0);

  timeline.value = timeline.max;
  f.event(timeline, 'input');
  const dates = [...new Set(sar.observations.map(row => row.date))].sort((a, b) => timestamp(a) - timestamp(b));
  const after = latestAt(sar.observations, 'la-boca', 'surface_water_area', dates.at(-1));
  assert.equal(f.query('#compare-button').disabled, false);
  assert.ok([...f.query('#before-date').options].every(option => timestamp(option.value) < timestamp(after.date)));
  f.click(f.query('#compare-button'));
  assert.equal(f.query('#compare-button').getAttribute('aria-pressed'), 'true');
  assert.equal(f.query('#compare-controls').hidden, false);

  f.click(play);
  f.click(f.query('#story-alberto'));
  assert.equal(f.timers.size, 0, 'story selection pauses playback');
  f.click(play);
  f.query('#timeline-mode').value = 'urban';
  f.event(f.query('#timeline-mode'), 'change');
  assert.equal(f.timers.size, 0, 'changing timeline mode pauses playback');
  f.click(play);
  Object.defineProperty(f.window.document, 'hidden', { configurable: true, value: true });
  f.event(f.window.document, 'visibilitychange');
  assert.equal(f.timers.size, 0, 'hidden documents pause playback');
  f.click(play);
  f.window.dispatchEvent(new f.window.Event('pagehide'));
  assert.equal(f.timers.size, 0, 'leaving the page pauses playback');
});
