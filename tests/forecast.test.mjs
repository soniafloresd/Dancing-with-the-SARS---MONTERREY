import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { createForecast, projectStorage, historicalMonthlyChanges, persistenceBacktest, storageDiagnostics, quantile, latestOfficialSnapshot } from '../public/aqua-forecast.mjs';

const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const [storage, weather, artifact, rawWeather] = await Promise.all([
  read('../public/data/hydrology/storage.json'), read('../public/data/hydrology/weather.json'),
  read('../public/data/forecast/index.json'), read('../public/data/forecast/weather-response.json'),
]);
const record = (date, value, extra = {}) => ({ id: date, areaId: 'la-boca', date, value, variable: 'storage', unit: 'hm3', quality: 'observed', sourceId: 'official', ...extra });

test('persistence preserves the observed volume with a dated stale input and exact horizon', () => {
  const state = projectStorage(storage.observations, { reservoirId: 'la-boca', forecastOrigin: '2026-11-15', horizon: 90 });
  assert.equal(state.baselineStorage, 38.701);
  assert.equal(state.projectedStorage, 38.701);
  assert.equal(state.storageDate, '2026-11-03');
  assert.equal(state.inputAgeDays, 12);
  assert.equal(state.targetDate, '2027-02-13');
  assert.equal(state.monthlyChange, 0);
  assert.match(state.uncertaintyLabel, /sin probabilidad.*no validado/);
});

test('historical scenarios never learn future months, bridge a gap, or use estimated records', () => {
  const rows = [10, 8, 9, 7, 6, 5, 4, 3].map((value, i) => record(`2022-${String(i + 1).padStart(2, '0')}`, value));
  const options = { reservoirId: 'la-boca', forecastOrigin: '2022-08', horizon: 60, scenario: 'historical_low' };
  const base = projectStorage(rows, options);
  assert.equal(base.historicalChangeCount, 7);
  assert.deepEqual(projectStorage([...rows, record('2022-09', 10000)], options), base);
  assert.equal(projectStorage(rows, { ...options, forecastOrigin: '2022-06' }).projectedStorage, null);
  const missing = rows.filter(row => row.date !== '2022-04');
  assert.equal(historicalMonthlyChanges(missing, 'la-boca', '2022-08').length, 5);
  const estimated = rows.map(row => row.date === '2022-04' ? { ...row, quality: 'estimated' } : row);
  assert.equal(historicalMonthlyChanges(estimated, 'la-boca', '2022-08').length, 5);
  assert.equal(base.projectedStorage, 0);
  assert.equal(base.clippedAtZero, false, 'this fixture reaches exactly zero, not a negative value');
  assert.equal(projectStorage(rows, { ...options, horizon: 90 }).clippedAtZero, true);
  assert.equal(quantile([1, 2, 3, 4], .25), 1.75);
});

test('missing and rejected inputs remain unavailable rather than becoming a zero-volume forecast', () => {
  const options = { reservoirId: 'la-boca', forecastOrigin: '2026-11-15', horizon: 30 };
  assert.equal(projectStorage([], options).projectedStorage, null);
  assert.equal(projectStorage([record('2026-11-14', null, { quality: 'failed_quality' })], options).baselineStorage, null);
  assert.equal(projectStorage([record('2026-11-16', 10)], options).baselineStorage, null);
  assert.throws(() => projectStorage([], { ...options, horizon: 365 }), /Invalid forecast/);
});

test('real archive supports only retrospective nominal-month diagnostics, not exact daily validation', () => {
  const audit = storageDiagnostics(storage.observations);
  assert.equal(audit.total, 126);
  assert.equal(audit.observed, 114);
  assert.equal(audit.estimated, 12);
  assert.ok(audit.areas.every(area => area.dailyObserved === 6 && area.monthlyObserved === 32));
  const score = persistenceBacktest(storage.observations);
  assert.ok(score.exactDaily.every(row => row.count === 0 && row.mae === null && row.rmse === null));
  assert.deepEqual(score.monthly.filter(row => row.areaId === 'la-boca').map(row => row.count), [29, 26, 23]);
  assert.ok(Math.abs(score.monthly.find(row => row.areaId === 'la-boca' && row.leadMonths === 1).mae - 2.2758620689655173) < 1e-10);
  const cut = [record('2022-01', 5), record('2022-02', 10, { quality: 'estimated' }), record('2022-03', 20)];
  assert.ok(persistenceBacktest(cut).monthly.every(row => row.count === 0), 'an estimated intervening month cannot be skipped for a longer lead');
});

test('weather and ten-year reference artifacts preserve actual response provenance and their limited horizons', () => {
  assert.equal(createHash('sha256').update(rawWeather.raw).digest('hex'), rawWeather.sha256);
  const raw = JSON.parse(rawWeather.raw);
  assert.equal(artifact.weather.modelRunAt, null, 'response generation/retrieval must not be invented as model issuance');
  assert.equal(artifact.model.weatherUsedForStorage, false);
  assert.equal(artifact.weather.areas.length, 3);
  for (const [i, area] of artifact.weather.areas.entries()) {
    assert.equal(area.daily.length, 16);
    assert.deepEqual(area.daily.map(row => row.date), raw[i].daily.time);
    assert.deepEqual(area.daily.map(row => row.precipitation), raw[i].daily.precipitation_sum);
    assert.ok(area.daily.every(row => row.relativeHumidity === null || (row.relativeHumidity >= 0 && row.relativeHumidity <= 100)));
  }
  assert.equal(artifact.climate.period, '2015–2024');
  assert.ok(artifact.climate.areas.every(area => area.months.length === 12 && area.months.every(month => month.completeYears === 10)));
});

function domFixture(t) {
  const errors = [], virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM('<main id="forecast"></main>', { url: 'http://localhost/', virtualConsole });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: dom.window.document });
  let controller;
  t.after(() => { controller?.destroy(); dom.window.close(); if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; assert.deepEqual(errors, []); });
  return { window: dom.window, mount(options) { controller = createForecast(dom.window.document.querySelector('#forecast'), options); return controller; },
    query: selector => dom.window.document.querySelector(selector), change(selector, value) { const element = dom.window.document.querySelector(selector); element.value = value; element.dispatchEvent(new dom.window.Event('change', { bubbles: true })); } };
}

test('forecast defaults to current official records and separates historical exploration from the map calendar', t => {
  const f = domFixture(t), changes = [];
  const ui = f.mount({ storage, weather, forecastData: artifact, selectedDate: '2022-06', currentDate: '2026-11-15', onChange: state => changes.push(state) });
  assert.equal(ui.getState().baselineStorage, 38.701);
  assert.equal(ui.getState().storageDate, '2026-11-03');
  assert.equal(ui.getState().mode, 'current');
  assert.equal(ui.getState().forecastOrigin, '2026-11-03');
  assert.equal(ui.getState().targetDate, '2026-12-03');
  assert.equal(ui.getState().observationAgeDays, 12);
  assert.equal(ui.getState().targetHasPassed, false);
  assert.equal(f.query('[data-forecast-stale]'), null);
  assert.equal(f.query('.aq-forecast-method').open, false);
  assert.match(f.query('[data-forecast-summary]').textContent, /1,001.9 hm³/);
  assert.match(f.query('[data-forecast-summary]').textContent, /Faltan demanda, operación y otras fuentes/);
  assert.equal(f.query('.aq-forecast-graphic').closest('details'), f.query('.aq-forecast-method'));
  assert.equal(ui.getState().weatherIssuedAt, null);
  assert.equal(ui.getState().weatherContextIsIndependent, true);
  assert.equal(ui.getState().weatherPeriodStart, artifact.weather.areas[1].daily[0].date);
  assert.equal(ui.getState().weatherPeriodEnd, artifact.weather.areas[1].daily[6].date);
  assert.equal(ui.getState().weatherSourceId, artifact.weather.sourceId);
  assert.equal(f.query('.aq-forecast-graphic svg').getAttribute('role'), 'img');
  assert.match(f.query('.aq-forecast-graphic desc').textContent, /sin banda de confianza/);
  f.change('[data-forecast-control="horizon"]', '90');
  f.change('[data-forecast-control="scenario"]', 'historical_high');
  assert.equal(ui.getState().horizon, 90);
  assert.equal(ui.getState().scenario, 'historical_high');
  assert.ok(Number.isFinite(ui.getState().projectedStorage));
  ui.setReservoir('cerro-prieto');
  assert.equal(ui.getState().reservoirId, 'cerro-prieto');
  assert.equal(f.query('[data-forecast-control="reservoir"]').value, 'cerro-prieto');
  ui.setDate('2022-06');
  assert.equal(ui.getState().forecastOrigin, '2026-11-03', 'changing the map calendar never backdates current mode');
  f.query('[data-forecast-mode="historical"]').click();
  assert.equal(ui.getState().forecastOrigin, '2022-06-30');
  assert.equal(ui.getState().mode, 'historical');
  assert.equal(f.query('[data-forecast-control="date"]').value, '2022-06-30');
  assert.match(f.query('[data-forecast-anchor]').textContent, /día no especificado/);
  assert.match(f.query('.aq-forecast-weather').textContent, /aunque explores otro año; no entra al cálculo/);
  assert.ok(f.query('.aq-forecast-weather').textContent.includes(artifact.weather.retrievedAt));
  assert.match(f.query('[data-forecast-backtest]').textContent, /no valida horizontes diarios/);
  assert.ok(changes.length >= 5);
  const detached = ui.getState(); detached.projectedStorage = 999999;
  assert.notEqual(ui.getState().projectedStorage, 999999);
  ui.setDate('1900-01-01');
  assert.equal(ui.getState().projectedStorage, null);
  assert.equal(f.query('.aq-forecast-graphic'), null);
  assert.match(f.query('[data-forecast-uncertainty]').textContent, /Sin registro observado previo/);
  assert.doesNotMatch(f.query('.aq-forecast-main').textContent, /—\s*hm³/);
  f.query('[data-forecast-mode="current"]').click();
  assert.equal(ui.getState().forecastOrigin, '2026-11-03');
  assert.equal(ui.getState().storageDate, '2026-11-03');
  assert.equal(ui.getState().baselineStorage, 248.947);
});

test('unavailable rain never becomes zero or changes storage math', t => {
  const f = domFixture(t);
  const altered = structuredClone(artifact);
  altered.weather.areas.find(area => area.areaId === 'la-boca').daily[0].precipitation = null;
  const ui = f.mount({ storage, forecastData: altered, selectedDate: '2022-06', currentDate: '2026-11-15' });
  assert.equal(ui.getState().rainfallNext7Days, null);
  assert.equal(ui.getState().projectedStorage, 38.701);
  assert.match(f.query('.aq-weather-summary').textContent, /—/);
});

test('the latest official snapshot never adds different dates, missing areas, estimates or future records', () => {
  const latest = latestOfficialSnapshot(storage.observations, '2026-11-15');
  assert.equal(latest.date, '2026-11-03');
  assert.ok(Math.abs(latest.total - 1001.876) < 1e-9);
  const differentDates = [...storage.observations, record('2026-11-04', 36)];
  const staggered = latestOfficialSnapshot(differentDates, '2026-11-15');
  assert.equal(staggered.records.find(row => row.areaId === 'la-boca').value, 36);
  assert.equal(staggered.total, null);
  assert.equal(staggered.date, null);
  assert.equal(latestOfficialSnapshot(storage.observations.filter(row => row.areaId !== 'la-boca'), '2026-11-15').total, null);
  assert.deepEqual(latestOfficialSnapshot([...storage.observations, record('2026-11-14', 99, { quality: 'estimated' }), record('2026-11-16', 100)], '2026-11-15'), latest);
});

test('historical mode keeps its manual date and current records available when toggled', t => {
  const f = domFixture(t);
  const ui = f.mount({ storage, forecastData: artifact, selectedDate: '2022-06', currentDate: '2026-11-15' });
  f.query('[data-forecast-mode="historical"]').click();
  f.change('[data-forecast-control="date"]', '2024-06-20');
  assert.equal(ui.getState().forecastOrigin, '2024-06-20');
  assert.ok(ui.getState().storageDate <= '2024-06-20');
  f.query('[data-forecast-mode="current"]').click();
  assert.equal(ui.getState().storageDate, '2026-11-03');
  f.query('[data-forecast-mode="historical"]').click();
  assert.equal(ui.getState().forecastOrigin, '2024-06-20');
});

test('each current scenario starts at its own actual observation, not at another reservoir date or today', t => {
  const f = domFixture(t);
  const changed = { ...storage, observations: [...storage.observations.filter(row => row.date !== '2026-11-03'), record('2026-11-01', 36)] };
  const ui = f.mount({ storage: changed, forecastData: artifact, selectedDate: '2022-06', currentDate: '2026-11-15' });
  assert.equal(ui.getState().forecastOrigin, '2026-11-01');
  assert.equal(ui.getState().storageDate, '2026-11-01');
  assert.equal(ui.getState().targetDate, '2026-12-01');
  assert.equal(ui.getState().targetHasPassed, false);
  assert.equal(f.query('[data-forecast-stale]'), null);
  assert.match(f.query('[data-forecast-summary]').textContent, /No hay un corte completo y de la misma fecha/);
  ui.setReservoir('cerro-prieto');
  assert.equal(ui.getState().forecastOrigin, '2026-10-12');
  assert.equal(ui.getState().storageDate, '2026-10-12');
  assert.equal(ui.getState().targetDate, '2026-11-11');
  assert.equal(ui.getState().targetHasPassed, true);
});

test('each reservoir has a numeric reference prediction at all horizons from its latest government record', t => {
  const f = domFixture(t);
  const ui = f.mount({ storage, forecastData: artifact, selectedDate: '1995', currentDate: '2026-11-15' });
  for (const [areaId, value] of [['la-boca',38.701],['cerro-prieto',248.947],['el-cuchillo',714.228]]) {
    ui.setReservoir(areaId);
    for (const horizon of [30,60,90]) {
      f.change('[data-forecast-control="horizon"]', String(horizon));
      assert.equal(ui.getState().projectedStorage, value);
      assert.equal(ui.getState().storageDate, '2026-11-03');
      assert.equal(ui.getState().scenario, 'persistence');
      assert.match(f.query('[data-forecast-prediction-label]').textContent, new RegExp(`Predicción base a ${horizon} días`));
      assert.match(f.query('[data-forecast-record-source] a').href, /^https:\/\/ayd\.sadm\.gob\.mx\//);
      assert.doesNotMatch(f.query('[data-forecast-value]').textContent, /Sin estimación|—/);
      assert.match(f.query('[data-forecast-summary]').textContent, /mantiene el volumen observado/);
    }
  }
});

test('a historical period with too few changes keeps an explicit baseline prediction and can recover from an absent record', t => {
  const f = domFixture(t);
  const ui = f.mount({ storage, forecastData: artifact, selectedDate: '2021-11', currentDate: '2026-11-15' });
  f.change('[data-forecast-control="scenario"]', 'historical_high');
  f.query('[data-forecast-mode="historical"]').click();
  assert.equal(ui.getState().scenario, 'persistence');
  assert.equal(ui.getState().projectedStorage, ui.getState().baselineStorage);
  assert.equal(ui.getState().usedReferenceFallback, true);
  assert.ok(f.query('[data-forecast-fallback]'));
  assert.equal(f.query('[data-forecast-control="scenario"]').options.length, 1);
  assert.match(f.query('[data-forecast-summary]').textContent, /del corte histórico/);
  ui.setDate('1995-01-01');
  assert.equal(ui.getState().projectedStorage, null, 'No current government observation is relabeled as historical');
  f.query('[data-forecast-current-recovery]').click();
  assert.equal(ui.getState().mode, 'current');
  assert.equal(ui.getState().projectedStorage, 38.701);
  assert.equal(ui.getState().storageDate, '2026-11-03');
});

test('the official transfer announcement is disclosed without subtracting an unverified executed volume', async t => {
  const officialContext = await read('../public/data/forecast/official-context.json');
  const f = domFixture(t);
  const ui = f.mount({ storage, forecastData: artifact, officialContext, selectedDate: '2022-06', currentDate: '2026-11-15' });
  assert.equal(f.query('[data-forecast-operation]'), null);
  ui.setReservoir('el-cuchillo');
  assert.equal(ui.getState().projectedStorage, 714.228);
  assert.match(f.query('[data-forecast-operation]').textContent, /160 hm³.*no conocemos aquí el volumen ejecutado/);
  assert.match(f.query('[data-forecast-operation] a').href, /gob\.mx\/conagua\/prensa\//);
  assert.equal(officialContext.operationalEvents[0].executedVolumeHm3, null);
  f.query('[data-forecast-mode="historical"]').click();
  assert.equal(f.query('[data-forecast-operation]'), null, 'The future announcement must not influence a 2022 exploration');
});
