// Final browser acceptance, using an isolated profile. No personal browser data.
// Install Playwright in .cache/browser-tools or set PLAYWRIGHT_MODULE.
// AQUA_BEFORE_URL optionally captures an actual baseline; none is fabricated.
// Missing modules/browsers and launch failures produce a failed report.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const url = process.env.AQUA_URL || 'http://127.0.0.1:4175/aqua.html';
const output = new URL('../artifacts/ux-final/', import.meta.url);
await mkdir(output, { recursive: true });
const report = { checkedAt: new Date().toISOString(), url, passed: false, browserLaunched: false, stage: 'launch', checks: [], pageErrors: [], consoleErrors: [], httpErrors: [], requestFailures: [], screenshots: [], viewports: [], baseline: process.env.AQUA_BEFORE_URL ? 'requested' : 'not supplied; no before capture claimed' };
let browser, page;
try {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '../.cache/browser-tools/node_modules/playwright/index.mjs');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  report.browserLaunched = true;
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(25000);
  const capture = async (name, locator = page) => {
    await locator.screenshot({ path: fileURLToPath(new URL(name, output)), ...(locator === page ? { fullPage: true } : {}) });
    report.screenshots.push(name);
  };
  const options = selector => page.locator(`${selector} option`).evaluateAll(items => items.map(item => item.value));
  const imagesReady = (selector, minimum = 1) => page.waitForFunction(({ selector, minimum }) => {
    const images = [...document.querySelectorAll(selector)];
    return images.length >= minimum && images.every(image => image.complete && image.naturalWidth > 0);
  }, { selector, minimum });
  const check = (name, details) => report.checks.push({ name, passed: true, ...(details ? { details } : {}) });
  const ready = async () => {
    await page.locator('#app-status[data-full-status]').waitFor();
    await page.locator('[data-demand="population"]').waitFor();
    await page.locator('[data-forecast-anchor]').waitFor();
    await page.evaluate(() => document.fonts.ready);
  };
  const noOverflow = async label => {
    const metrics = await page.evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth,
      offenders: [...document.querySelectorAll('main *, header *')].filter(node => {
        const box = node.getBoundingClientRect();
        return box.width > 0 && (box.right > innerWidth + 1 || box.left < -1) && !node.closest('.leaflet-map-pane, .demand-table-scroll');
      }).slice(0, 12).map(node => ({ tag: node.tagName, id: node.id, className: typeof node.className === 'string' ? node.className : '' })) }));
    assert.ok(metrics.width <= metrics.viewport + 1, `${label}: horizontal overflow ${JSON.stringify(metrics)}`);
  };
  const json = async path => {
    const response = await page.request.get(new URL(path, url).href);
    assert.equal(response.ok(), true, `Dataset unavailable: ${path}`);
    return response.json();
  };
  if (process.env.AQUA_BEFORE_URL) {
    report.stage = 'optional baseline';
    await page.goto(process.env.AQUA_BEFORE_URL); await page.locator('#app-status[data-full-status]').waitFor();
    await capture('before-desktop.png');
    await page.setViewportSize({ width: 390, height: 844 }); await capture('before-mobile.png');
    await page.setViewportSize({ width: 1440, height: 1000 }); report.baseline = 'captured from AQUA_BEFORE_URL';
  }
  page.on('pageerror', error => report.pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.consoleErrors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) report.httpErrors.push({ status: response.status(), url: response.url() }); });
  page.on('requestfailed', request => {
    // Switching epochs may intentionally cancel the superseded image request.
    if (!request.failure()?.errorText?.includes('ERR_ABORTED')) report.requestFailures.push({ url: request.url(), error: request.failure()?.errorText });
  });
  report.stage = 'initial render and navigation';
  await page.goto(url); await ready();
  const [sar, urban, demandData, nisar, storage] = await Promise.all([json('/data/sar/index.json'), json('/data/urban/index.json'), json('/data/demand/population.json'), json('/data/sar/nisar-browse.json'), json('/data/hydrology/storage.json')]);
  assert.deepEqual(await page.locator('.topbar nav a').allTextContents(), ['Explorar', 'Entender', 'Predecir', 'Actuar']);
  assert.equal(await page.locator('#advanced-analysis').evaluate(element => element.open), false);
  assert.equal(await page.locator('#timeline-mode').isVisible(), false, 'The main reservoir view has one water source, without a source picker');
  await imagesReady('#aqua-map .leaflet-optical-pane img'); await capture('after-desktop.png');
  for (const link of await page.locator('.topbar nav a').all()) {
    const href = await link.getAttribute('href'); await link.click();
    assert.equal(new URL(page.url()).hash, href); assert.equal(await page.locator(href).isVisible(), true);
  }
  await page.locator('#explore-city-story').click();
  assert.equal(await page.locator('#timeline-mode').inputValue(), 'urban');
  assert.equal(await page.locator('#map-view-urban').getAttribute('aria-pressed'), 'true');
  await page.locator('#urban-layer-status[data-state="ready"]').waitFor();
  await page.locator('#explore-water-story').click();
  assert.equal(await page.locator('#timeline-mode').inputValue(), 'radar');
  assert.equal(await page.locator('#map-view-water').getAttribute('aria-pressed'), 'true');
  check('Four navigation destinations, both story CTAs and advanced analysis initially closed');

  report.stage = 'exact radar catalog';
  await page.locator('#experience-toggle').click();
  assert.equal(await page.locator('#timeline-mode').isVisible(), true, 'Other map sources remain available only in advanced tools');
  const reservoirIds = await page.locator('.reservoir-card').evaluateAll(cards => cards.map(card => card.dataset.area));
  for (const areaId of reservoirIds) {
    await page.locator(`.reservoir-card[data-area="${areaId}"]`).click();
    const rows = sar.observations.filter(row => row.areaId === areaId && row.variable === 'surface_water_area' && row.assets?.radarImage).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const dates = [...new Set(rows.map(row => row.date))], years = [...new Set(dates.map(date => date.slice(0, 4)))];
    assert.ok(dates.length, `${areaId}: actual radar acquisitions required`);
    assert.deepEqual(await options('#timeline-year'), years);
    assert.equal(years.includes('1995'), false, '1995 cannot be offered as a radar year');
    assert.equal(await page.locator('#master-timeline').getAttribute('max'), String(dates.length - 1));
    for (const year of years) {
      await page.locator('#timeline-year').selectOption(year);
      const actualDates = dates.filter(date => date.startsWith(year));
      assert.deepEqual(await options('#observation-date'), actualDates);
      await page.locator('#observation-date').selectOption(actualDates[0]);
      assert.equal(await page.locator('#observation-date').inputValue(), actualDates[0]);
      assert.equal(await page.locator('#master-timeline').inputValue(), String(dates.indexOf(actualDates[0])));
    }
    const rejected = rows.find(row => row.quality === 'failed_quality' || !Number.isFinite(row.value));
    if (rejected) {
      await page.locator('#timeline-year').selectOption(rejected.date.slice(0, 4)); await page.locator('#observation-date').selectOption(rejected.date);
      assert.equal(await page.locator('.area-metric').isVisible(), false);
      await page.waitForFunction(() => document.querySelectorAll('#aqua-map .leaflet-afterWater-pane path').length === 0);
      assert.match(await page.locator('#map-observation-status').textContent(), /sin medición fiable/);
      await imagesReady('#aqua-map .leaflet-afterRadar-pane img');
      assert.equal(new URL(await page.locator('#aqua-map .leaflet-afterRadar-pane img').getAttribute('src'), url).href, new URL(rejected.assets.radarImage, url).href);
      await capture(`after-radar-rejected-${areaId}.png`, page.locator('.map-workspace'));
    }
    const measured = rows.find(row => Number.isFinite(row.value) && !['failed_quality', 'unavailable'].includes(row.quality) && row.assets?.maskGeojson);
    assert.ok(measured, `${areaId}: a usable acquisition is required for this acceptance case`);
    await page.locator('#timeline-year').selectOption(measured.date.slice(0, 4)); await page.locator('#observation-date').selectOption(measured.date);
    await page.waitForFunction(() => document.querySelectorAll('#aqua-map .leaflet-afterWater-pane path').length > 0);
    assert.equal(await page.locator('.area-metric').isVisible(), true); assert.equal(await page.locator('#surface-date').isVisible(), true);
    check(`Exact radar years/dates and quality-aware measurements: ${areaId}`, { dates });
  }
  await page.locator('.reservoir-card[data-area="la-boca"]').click(); await capture('after-map-water.png', page.locator('.map-workspace'));

  report.stage = 'radar playback';
  const playbackDates = [...new Set(sar.observations.filter(row => row.areaId === 'la-boca' && row.variable === 'surface_water_area' && row.assets?.radarImage).map(row => row.date))].sort((a, b) => Date.parse(a) - Date.parse(b));
  assert.ok(playbackDates.length > 3, 'The playback case requires two transitions before the final acquisition');
  await page.locator('#timeline-year').selectOption(playbackDates.at(-1).slice(0, 4));
  await page.locator('#observation-date').selectOption(playbackDates.at(-1));
  await page.locator('#play-button').click();
  // Actual production timer: no fake clock, injected speed or generated dates.
  for (const date of playbackDates.slice(0, 3)) {
    await page.waitForFunction(expected => document.querySelector('#observation-date').value === expected, date, { timeout: 5000, polling: 100 });
    assert.equal(await page.locator('#timeline-year').inputValue(), date.slice(0, 4));
    assert.equal(await page.locator('#master-timeline').inputValue(), String(playbackDates.indexOf(date)));
  }
  await page.locator('#play-button').click();
  assert.equal(await page.locator('#play-button').getAttribute('aria-label'), 'Reproducir línea temporal');
  const paused = await page.evaluate(() => ({ date: document.querySelector('#observation-date').value, started: performance.now() }));
  await page.waitForFunction(({ date, started }) => {
    if (document.querySelector('#observation-date').value !== date) throw new Error('Manual pause did not stop timeline playback');
    return performance.now() - started >= 2700;
  }, paused, { timeout: 5000, polling: 100 });
  check('Play restarts the final radar date at the first actual acquisition, advances twice, and pauses without changing the clock');

  report.stage = 'NISAR catalog and preview';
  await page.locator('#timeline-mode').selectOption('nisar');
  for (const areaId of reservoirIds) {
    await page.locator(`.reservoir-card[data-area="${areaId}"]`).click();
    const layers = nisar.layers.filter(layer => layer.areaId === areaId && layer.url).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const dates = [...new Set(layers.map(layer => layer.date))];
    assert.equal(dates.length, 1, `${areaId}: this verified NISAR catalog contains one actual preview`);
    assert.deepEqual(await options('#timeline-year'), [dates[0].slice(0, 4)]);
    assert.deepEqual(await options('#observation-date'), dates);
    assert.equal(await page.locator('#observation-date').inputValue(), dates[0]);
    assert.equal(await page.locator('#play-button').isDisabled(), true);
    assert.equal(await page.locator('#master-timeline').isDisabled(), true);
    await imagesReady('#aqua-map .leaflet-nisar-pane img');
    assert.equal(new URL(await page.locator('#aqua-map .leaflet-nisar-pane img').getAttribute('src'), url).href, new URL(layers[0].url, url).href);
    assert.equal(await page.locator('#aqua-map .leaflet-afterWater-pane path').count(), 0);
    assert.equal(await page.locator('#aqua-map .leaflet-afterRadar-pane img').count(), 0);
    assert.match(await page.locator('#surface-value').textContent(), /GCOV.*RGB/);
    assert.doesNotMatch(await page.locator('#surface-value').textContent(), /km²|hm³/);
    await capture(`after-nisar-${areaId}.png`, page.locator('.map-workspace'));
    check(`Single-date NISAR preview, disabled playback and no water measurement: ${areaId}`, { dates });
  }

  report.stage = 'official storage dates and monthly precision';
  await page.locator('#timeline-mode').selectOption('storage');
  // Monthly records are ordered by their published interval end, never relabeled as daily acquisitions.
  const storageOrder = row => row.periodEnd ? Date.parse(row.periodEnd) : /^\d{4}-\d{2}$/.test(row.date)
    ? Date.UTC(Number(row.date.slice(0, 4)), Number(row.date.slice(5, 7)), 0) : Date.parse(row.date);
  for (const areaId of reservoirIds) {
    await page.locator(`.reservoir-card[data-area="${areaId}"]`).click();
    const rows = storage.observations.filter(row => row.areaId === areaId && row.variable === 'storage' && Number.isFinite(row.value) && ['observed', 'estimated'].includes(row.quality)).sort((a, b) => storageOrder(a) - storageOrder(b));
    const dates = [...new Set(rows.map(row => row.date))], years = [...new Set(dates.map(date => date.slice(0, 4)))];
    assert.ok(dates.length); assert.deepEqual(await options('#timeline-year'), years);
    for (const year of years) {
      await page.locator('#timeline-year').selectOption(year);
      assert.deepEqual(await options('#observation-date'), dates.filter(date => date.startsWith(year)));
    }
    const monthly = rows.find(row => row.granularity === 'month');
    assert.ok(monthly, `${areaId}: monthly official records must be covered`);
    await page.locator('#timeline-year').selectOption(monthly.date.slice(0, 4));
    await page.locator('#observation-date').selectOption(monthly.date);
    assert.match(await page.locator('#observation-date option:checked').textContent(), /mensual/);
    assert.match(await page.locator('#surface-date').textContent(), /día no especificado/);
    assert.match(await page.locator('#surface-value').textContent(), /hm³/);
    assert.equal(await page.locator('#aqua-map .leaflet-beforeWater-pane path, #aqua-map .leaflet-afterWater-pane path').count(), 0);
    assert.equal(await page.locator('#aqua-map .leaflet-beforeRadar-pane img, #aqua-map .leaflet-afterRadar-pane img, #aqua-map .leaflet-nisar-pane img').count(), 0);
    assert.equal(await page.locator('#compare-button').isDisabled(), true);
    await capture(`after-storage-monthly-${areaId}.png`, page.locator('.map-workspace'));
    await page.locator('#timeline-year').selectOption(dates.at(-1).slice(0, 4)); await page.locator('#observation-date').selectOption(dates.at(-1));
    assert.equal(await page.locator('#observation-date').inputValue(), dates.at(-1));
    check(`Official storage dates retain monthly precision and display no radar/water masks: ${areaId}`, { monthly: monthly.date, latest: dates.at(-1) });
  }
  await page.locator('.reservoir-card[data-area="la-boca"]').click();

  report.stage = 'storage chart offers only years with records';
  const storageYears = [...new Set(storage.observations.filter(row => row.variable === 'storage' && row.unit === 'hm3' && Number.isFinite(row.value) && ['observed', 'estimated'].includes(row.quality)).map(row => row.date.slice(0, 4)))].sort().reverse();
  assert.deepEqual((await options('[data-chart-year]')).filter(Boolean), storageYears);
  assert.equal(storageYears.includes('1995'), false);
  await page.locator('[data-chart-year]').selectOption(storageYears[0]);
  const chartSeries = await page.locator('[data-chart-series]').evaluateAll(items => items.map(item => item.dataset.chartSeries));
  for (const areaId of chartSeries) await page.locator(`[data-chart-series="${areaId}"]`).click();
  assert.equal(await page.locator('[data-chart-year]').isDisabled(), true);
  assert.deepEqual((await options('[data-chart-year]')).filter(Boolean), []);
  for (const areaId of chartSeries) await page.locator(`[data-chart-series="${areaId}"]`).click();
  assert.equal(await page.locator('[data-chart-year]').inputValue(), storageYears[0]);
  check('Storage years come from official records and hiding all series preserves the selected period');

  report.stage = 'urban epochs, toggles and comparison';
  await page.locator('#map-view-urban').click();
  const urbanYears = urban.observations.filter(row => row.variable === 'built_up_area' && Number.isFinite(row.value) && urban.layers.some(layer => layer.date === row.date && layer.url && (layer.role === 'built_up_surface' || layer.id?.startsWith('ghsl-built-')))).map(row => row.date).sort();
  assert.deepEqual(await options('#timeline-year'), urbanYears);
  const mapUrls = [];
  for (const year of ['1975', '1995', '2020']) {
    await page.locator('#timeline-year').selectOption(year); await page.locator('#urban-layer-status[data-state="ready"]').waitFor();
    await imagesReady('#aqua-map .leaflet-urban-pane img');
    const expected = urban.layers.find(layer => layer.date === year && (layer.role === 'built_up_surface' || layer.id?.startsWith('ghsl-built-')));
    const actual = await page.locator('#aqua-map .leaflet-urban-pane img').getAttribute('src');
    assert.equal(new URL(actual, url).href, new URL(expected.url, url).href); mapUrls.push(actual);
    assert.doesNotMatch(await page.locator('#surface-date').textContent(), /Adquisición:/);
    assert.equal(await page.locator('#aqua-map .leaflet-afterWater-pane path').count(), 0);
    await capture(`after-map-urban-${year}.png`, page.locator('.map-workspace'));
  }
  assert.equal(new Set(mapUrls).size, 3);
  await page.locator('#layer-urban').uncheck(); assert.equal(await page.locator('#aqua-map .leaflet-urban-pane img').count(), 0);
  await page.locator('#layer-urban').check(); await page.locator('#urban-layer-status[data-state="ready"]').waitFor();
  await page.locator('#compare-button').click(); await page.locator('#before-date').selectOption('1975');
  await imagesReady('#aqua-map .leaflet-beforeUrban-pane img'); await imagesReady('#aqua-map .leaflet-urban-pane img');
  assert.notEqual(await page.locator('#aqua-map .leaflet-beforeUrban-pane img').getAttribute('src'), await page.locator('#aqua-map .leaflet-urban-pane img').getAttribute('src'));
  assert.match(await page.locator('#urban-comparison-change').textContent(), /1975.*2020/);
  const clipBefore = await page.locator('#aqua-map .leaflet-urban-pane').evaluate(element => element.style.clipPath);
  await page.locator('#compare-divider').evaluate(element => { element.value = '70'; element.dispatchEvent(new Event('input', { bubbles: true })); });
  const clipAfter = await page.locator('#aqua-map .leaflet-urban-pane').evaluate(element => element.style.clipPath);
  assert.ok(clipBefore && clipAfter && clipBefore !== clipAfter, 'The divider must move the map clipping boundary');
  await capture('after-map-urban-comparison.png', page.locator('.map-workspace')); await page.locator('#compare-button').click();
  await page.locator('#ciudad').scrollIntoViewIfNeeded(); await imagesReady('.urban-built-image', 2); await imagesReady('.urban-context-image', 2);
  await page.locator('#urban-before-year').selectOption('1975'); await page.locator('#urban-after-year').selectOption('2020'); await imagesReady('.urban-built-image', 2);
  assert.notEqual(await page.locator('[data-urban-figure="before"] .urban-built-image').getAttribute('src'), await page.locator('[data-urban-figure="after"] .urban-built-image').getAttribute('src'));
  await page.locator('.urban-overlay-toggle input').uncheck();
  assert.equal(await page.locator('#urban-comparison').evaluate(element => element.classList.contains('urban-overlay-hidden')), true);
  await page.waitForFunction(() => [...document.querySelectorAll('.urban-built-image')].every(element => getComputedStyle(element).visibility === 'hidden'));
  await page.locator('.urban-overlay-toggle input').check();
  await page.locator('#urban-before-year').selectOption('1995'); await imagesReady('.urban-built-image', 2);
  await capture('after-city.png', page.locator('#ciudad'));
  check('GHSL 1975/1995/2020 use distinct authentic images; overlays and before/after divider operate independently');

  report.stage = 'population and domestic demand';
  assert.deepEqual(await options('[data-demand="year"]'), ['1990', '2000', '2010', '2020']);
  assert.equal(await page.locator('[data-demand="year"]').inputValue(), '2020');
  assert.match(await page.locator('[data-demand="population"]').textContent(), /1,142,994/);
  await page.locator('[data-demand="rate"]').fill('150'); await page.locator('[data-demand-view="demand"]').click();
  assert.equal(await page.locator('.demand-chart svg').count(), 1); assert.equal(await page.locator('.demand-chart path, .demand-chart polyline').count(), 0);
  const points = await page.locator('[data-census-year]').evaluateAll(items => items.map(item => ({ year: Number(item.dataset.censusYear), value: Number(item.dataset.value) })));
  assert.deepEqual(points, demandData.observations.map(row => ({ year: row.year, value: row.population * 150 * 365 / 1e9 })));
  assert.match(await page.locator('[data-demand="daily"]').textContent(), /171,449,100 litros/);
  await page.locator('[data-demand="year"]').selectOption('2000'); assert.match(await page.locator('[data-demand="population"]').textContent(), /1,110,997/);
  await page.locator('[data-demand="rate"]').fill('');
  assert.equal(await page.locator('[data-demand="rate"]').getAttribute('aria-invalid'), 'true');
  assert.equal(await page.locator('[data-demand="annual"]').textContent(), 'Sin cálculo'); assert.equal(await page.locator('[data-census-year]').count(), 0);
  await page.locator('[data-demand-view="population"]').click(); assert.equal(await page.locator('[data-census-year]').count(), 4);
  await page.locator('[data-demand="rate"]').fill('100'); await page.locator('[data-demand="year"]').selectOption('2020');
  await capture('after-demand.png', page.locator('#demand-module'));
  check('Four municipal censuses, editable assumption, exact litre/hm³ conversion and no zero-filled absence');

  report.stage = 'forecast and advice';
  const latest = await page.locator('[data-forecast-anchor]').textContent();
  assert.match(latest, /3 nov 2026/); assert.match(await page.locator('[data-forecast-value]').textContent(), /38[.,]7/);
  assert.equal(await page.locator('[data-forecast-mode="current"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.aq-forecast-method').evaluate(element => element.open), false);
  assert.match(await page.locator('[data-forecast-uncertainty]').textContent(), /no es un pronóstico validado/);
  assert.match(await page.locator('[data-forecast-summary]').textContent(), /Faltan demanda, operación y otras fuentes/);
  for (const areaId of reservoirIds) {
    await page.locator('[data-forecast-control="reservoir"]').selectOption(areaId);
    for (const horizon of ['30', '60', '90']) {
      await page.locator('[data-forecast-control="horizon"]').selectOption(horizon);
      assert.match(await page.locator('[data-forecast-value]').textContent(), /[0-9].*hm³/);
      assert.match(await page.locator('[data-forecast-prediction-label]').textContent(), new RegExp(`Predicción base a ${horizon} días`));
      assert.match(await page.locator('[data-forecast-record-source] a').getAttribute('href'), /ayd\.sadm\.gob\.mx/);
    }
    assert.equal(await page.locator('[data-forecast-operation]').count(), areaId === 'el-cuchillo' ? 1 : 0);
  }
  await page.locator('[data-forecast-control="reservoir"]').selectOption('la-boca');
  await page.locator('[data-forecast-control="horizon"]').selectOption('30');
  await capture('after-forecast-desktop.png', page.locator('#pronostico'));
  await page.locator('[data-forecast-mode="historical"]').click();
  await page.locator('[data-forecast-control="date"]').fill('2022-06-30'); await page.locator('[data-forecast-control="date"]').press('Tab');
  assert.match(await page.locator('[data-forecast-anchor]').textContent(), /2022/);
  await page.locator('[data-forecast-mode="current"]').click(); assert.equal(await page.locator('[data-forecast-anchor]').textContent(), latest);
  const recommendations = [];
  for (const profile of ['citizen', 'farmer']) {
    await page.locator(`[data-advisory-profile="${profile}"]`).click();
    assert.equal(await page.locator('.aq-advisory-quick li').count(), 2); assert.equal(await page.locator('.aq-advisory-more').evaluate(element => element.open), false);
    recommendations.push(await page.locator('.aq-advisory-quick').textContent());
    assert.match(await page.locator('.aq-advisory-official').getAttribute('href'), profile === 'farmer' ? /fao\.org/ : /gob\.mx/);
    if (profile === 'farmer') assert.equal(await page.locator('[data-advisory-weather-status]').isVisible(), true);
    await capture(`after-actions-${profile}.png`, page.locator('#acciones'));
  }
  assert.notEqual(recommendations[0], recommendations[1]);
  await page.locator('.aq-advisory-more > summary').click(); assert.equal(await page.locator('.aq-advisory-cards').isVisible(), true);
  await page.locator('.aq-advisory-more > summary').click();
  check('Latest official 3 Nov 2026 baseline, historical isolation, explicit uncertainty and distinct household/farm actions');

  report.stage = 'advanced presets and manual dates';
  await page.locator('#advanced-analysis > summary').click();
  for (const preset of ['water', 'climate', 'urban']) {
    await page.locator(`[data-multi-preset="${preset}"]`).click(); assert.equal(await page.locator('.multi-plot svg').count(), 1);
    const domain = await page.locator('.multi-plot svg').evaluate(svg => Object.fromEntries(['min', 'max', 'observedMin', 'observedMax'].map(key => [key, Number(svg.dataset[key])])));
    assert.ok(Object.values(domain).every(Number.isFinite), `${preset}: real domain required`);
    assert.ok(domain.min <= domain.observedMin && domain.max >= domain.observedMax);
    assert.ok(domain.max - domain.min <= Math.max(2 * 86400000, (domain.observedMax - domain.observedMin) * 1.061));
  }
  assert.equal(await page.locator('.multi-coverage-note').isVisible(), true); await capture('after-advanced.png', page.locator('#multivariable-chart'));
  await page.locator('[data-multi-preset="water"]').click(); await page.locator('.multi-date-picker > summary').click();
  await page.locator('[data-multi="start"]').fill('1995-01-01'); await page.locator('[data-multi="end"]').fill('1995-12-31');
  await page.locator('[data-multi-apply]').click(); assert.equal(await page.locator('.multi-plot svg').count(), 0, 'Empty manual intervals cannot generate observations');
  await page.locator('[data-multi-preset="water"]').click(); await page.locator('#advanced-analysis > summary').click();
  assert.equal(await page.locator('#advanced-analysis').evaluate(element => element.open), false);
  check('Three single-chart presets fit observed ranges; coverage gaps are disclosed and empty manual dates remain empty');

  report.stage = 'responsive desktop, tablet, mobile and landscape';
  for (const width of [1440, 1280, 1024, 768, 390, 375, 320]) {
    await page.setViewportSize({ width, height: 844 }); await page.goto(url); await ready(); await noOverflow(`${width}px initial`);
    await page.locator('#explore-city-story').click(); await page.locator('#timeline-year').selectOption('1995');
    await page.locator('#urban-layer-status[data-state="ready"]').waitFor(); await noOverflow(`${width}px urban`);
    await page.locator('#urban-comparison').scrollIntoViewIfNeeded();
    await imagesReady('.urban-built-image', 2); await imagesReady('.urban-context-image', 2); await noOverflow(`${width}px city`);
    await page.locator('[data-advisory-profile="farmer"]').click(); await page.locator('#advanced-analysis > summary').click();
    await page.locator('[data-multi-preset="water"]').click(); assert.equal(await page.locator('.multi-plot svg').count(), 1);
    await noOverflow(`${width}px advanced open`); await capture(`after-${width}px-advanced.png`, page.locator('#multivariable-chart'));
    await page.locator('#advanced-analysis > summary').click(); await capture(`after-${width}px.png`);
    if (width === 390) {
      await capture('after-map-mobile.png', page.locator('.map-workspace')); await capture('after-demand-mobile.png', page.locator('#demand-module'));
      await capture('after-forecast-mobile.png', page.locator('#pronostico'));
    }
    report.viewports.push({ width, height: 844, initial: true, urban: true, advancedOpen: true, screenshot: `after-${width}px.png` });
  }
  await page.setViewportSize({ width: 844, height: 390 }); await page.emulateMedia({ reducedMotion: 'reduce' });
  await noOverflow('844×390 landscape, reduced motion'); await capture('after-landscape.png');
  report.viewports.push({ width: 844, height: 390, reducedMotion: true });
  check('Seven desktop/tablet/mobile widths plus landscape: initial, urban and advanced views without horizontal overflow');
  assert.deepEqual(report.pageErrors, []); assert.deepEqual(report.consoleErrors, []); assert.deepEqual(report.httpErrors, []); assert.deepEqual(report.requestFailures, []);
  report.stage = 'complete'; report.passed = true;
} catch (error) {
  report.failure = error.stack || String(error); process.exitCode = 1;
  if (page && !page.isClosed()) {
    try { await page.screenshot({ path: fileURLToPath(new URL('failure-state.png', output)), fullPage: true }); report.screenshots.push('failure-state.png'); }
    catch (captureError) { report.failureCaptureError = String(captureError); }
  }
} finally {
  try { await browser?.close(); } catch (closeError) { report.closeError = String(closeError); report.passed = false; process.exitCode = 1; }
  await writeFile(new URL('browser-report.json', output), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
}
