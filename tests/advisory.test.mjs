import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { advisoryRecommendations, createAdvisory, ADVISORY_SOURCES } from '../public/aqua-advisory.mjs';
import { projectStorage } from '../public/aqua-forecast.mjs';
import { RESERVOIRS } from '../src/config.mjs';

const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const [storage, manifest, forecast] = await Promise.all([read('../public/data/hydrology/storage.json'), read('../public/data/advisory/sources.json'), read('../public/data/forecast/index.json')]);
const state = { ...projectStorage(storage.observations, { reservoirId: 'la-boca', forecastOrigin: '2026-11-15', horizon: 30, scenario: 'persistence' }),
  weatherRetrievedAt: '2026-11-15T00:00:00Z', weatherIssuedAt: null, weatherPeriodStart: '2026-11-15', weatherPeriodEnd: '2026-11-21', rainfallNext7Days: 14.7 };
const asOf = '2026-11-15T12:00:00Z';

test('advice direction follows the actual scenario difference, never percentile labels or low-fill thresholds', () => {
  const decline = advisoryRecommendations({ ...state, scenario: 'historical_high', projectedStorage: 30 }, 'citizen', asOf);
  assert.equal(decline.direction, 'decrease');
  assert.equal(decline.cards[0].id, 'household-loss-review');
  assert.match(decline.cards[0].reason, /cambio histórico alto/);
  assert.match(decline.cards[0].reason, /No describe una tendencia observada ni un nivel crítico/);
  const rise = advisoryRecommendations({ ...state, scenario: 'historical_low', projectedStorage: 40 }, 'citizen', asOf);
  assert.equal(rise.direction, 'increase');
  assert.equal(rise.cards[0].id, 'household-routine');
  assert.equal(advisoryRecommendations({ ...state, projectedStorage: null }, 'farmer', asOf).direction, 'unavailable');
});

test('missing, zero and stale weather are distinct and never diagnose drought', () => {
  const missing = advisoryRecommendations({ ...state, rainfallNext7Days: null }, 'farmer', asOf);
  assert.equal(missing.rainfallAvailable, false);
  assert.equal(missing.cards[1].id, 'field-rain-unknown');
  const zero = advisoryRecommendations({ ...state, rainfallNext7Days: 0 }, 'citizen', asOf);
  assert.equal(zero.rainfallAvailable, true);
  assert.equal(zero.cards[1].id, 'garden-needs-review');
  assert.match(zero.cards[1].body, /no demuestra sequía/);
  const fiveDays = advisoryRecommendations(state, 'farmer', '2026-11-20T00:00:00Z');
  assert.equal(fiveDays.weatherAgeDays, 5);
  assert.equal(fiveDays.weatherNeedsRefresh, true);
  assert.equal(fiveDays.rainfallAvailable, false);
  const expired = advisoryRecommendations({ ...state, weatherPeriodEnd: '2026-11-14' }, 'farmer', asOf);
  assert.equal(expired.weatherNeedsRefresh, true);
  assert.match(expired.cards[1].reason, /Actualiza el pronóstico/);
  assert.equal(advisoryRecommendations({ ...state, weatherRetrievedAt: null }, 'citizen', asOf).rainfallAvailable, false);
});

test('every recommendation links an inspected primary foundation and source manifests agree', () => {
  assert.deepEqual(manifest.sources.map(({ id, title, url }) => ({ id, title, url })), ADVISORY_SOURCES);
  const ids = new Set(manifest.sources.map(source => source.id));
  for (const profile of ['citizen', 'farmer']) {
    for (const projectedStorage of [null, 0, 34.249, 40]) {
      for (const rainfallNext7Days of [null, 0, 14.7]) {
        const advice = advisoryRecommendations({ ...state, projectedStorage, rainfallNext7Days }, profile, asOf);
        assert.ok(advice.cards.every(card => card.sourceIds.length > 0 && card.sourceIds.every(id => ids.has(id))));
      }
    }
  }
  assert.ok(manifest.sources.every(source => source.verifiedOn && source.evidence && source.scope));
});

test('advisory DOM preserves profile across forecast updates and exposes real dates without inventing issuance', t => {
  const errors = [], virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM('<main id="advice"></main>', { url: 'http://localhost/', virtualConsole });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: dom.window.document });
  const container = document.querySelector('#advice');
  const current = { ...state, weatherRetrievedAt: forecast.weather.retrievedAt };
  const ui = createAdvisory(container, { forecastState: current, storage, reservoirs: RESERVOIRS });
  t.after(() => { ui.destroy(); dom.window.close(); if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; assert.deepEqual(errors, []); });
  assert.equal(container.querySelectorAll('[data-advisory-card]').length, 3);
  assert.equal(container.querySelector('.aq-advisory-more').open, false);
  assert.equal(container.querySelectorAll('.aq-advisory-actions li').length, 2);
  assert.equal(container.querySelector('[data-advisory-profile="citizen"]').textContent, 'En casa');
  assert.equal(container.querySelector('[data-advisory-profile="farmer"]').textContent, 'En el campo');
  const citizenPrimary = container.querySelector('[data-advisory-primary]').textContent;
  assert.ok(container.querySelector('.aq-advisory-cards').closest('.aq-advisory-more'));
  assert.ok(container.querySelector('.aq-advisory-official').href.includes('conagua.gob.mx'));
  assert.match(container.querySelector('.aq-advisory-context').textContent, /La Boca.*38.7 hm³/);
  assert.ok(container.querySelector('.aq-advisory-time').textContent.includes(forecast.weather.retrievedAt));
  assert.match(container.querySelector('.aq-advisory-time').textContent, /hora de emisión del modelo no se conoce/);
  const button = container.querySelector('[data-advisory-profile="farmer"]'); button.focus(); button.click();
  assert.equal(container.querySelector('[data-advisory-profile="farmer"]').getAttribute('aria-pressed'), 'true');
  assert.equal(document.activeElement, container.querySelector('[data-advisory-profile="farmer"]'));
  assert.notEqual(container.querySelector('[data-advisory-primary]').textContent, citizenPrimary);
  assert.equal(container.querySelectorAll('.aq-advisory-actions li').length, 2);
  assert.ok(container.querySelector('.aq-advisory-official').href.includes('fao.org'));
  container.querySelector('.aq-advisory-more').open = true;
  ui.update({ ...current, reservoirId: 'cerro-prieto', projectedStorage: 200, baselineStorage: 248.947, scenario: 'historical_low', inputAgeDays: 12 });
  assert.equal(container.querySelector('[data-advisory-profile="farmer"]').getAttribute('aria-pressed'), 'true');
  assert.equal(container.querySelector('.aq-advisory-more').open, true);
  assert.match(container.querySelector('[data-advisory-primary]').textContent, /Reduce pérdidas/);
  assert.match(container.querySelector('.aq-advisory-context').textContent, /Cerro Prieto.*248.95 hm³/);
  assert.ok(container.querySelector('[data-advisory-card="irrigation-plan-review"]'));
  assert.match(container.querySelector('.aq-advisory-cards').textContent, /no determina una lámina ni un calendario/);
  assert.ok([...container.querySelectorAll('a')].every(link => link.protocol === 'https:' && link.rel.includes('noopener')));
  ui.update({});
  assert.match(container.querySelector('.aq-advisory-context').textContent, /Sin base de almacenamiento observada/);
  assert.ok(container.querySelector('[data-advisory-card="field-rain-unknown"]'));
});

test('the quick advice stays brief and changes with the scenario for both profiles', () => {
  for (const profile of ['citizen', 'farmer']) {
    const decline = advisoryRecommendations({ ...state, projectedStorage: 30 }, profile, asOf);
    const rise = advisoryRecommendations({ ...state, projectedStorage: 40 }, profile, asOf);
    assert.notEqual(decline.primary, rise.primary);
    assert.notDeepEqual(decline.actions, rise.actions);
    for (const advice of [decline, rise, advisoryRecommendations({}, profile, asOf)]) {
      assert.equal(advice.actions.length, 2);
      assert.ok(advice.actions.every(action => action.split(/\s+/).length <= 13));
      assert.ok(advice.primary.split(/\s+/).length <= 14);
    }
  }
});

test('agricultural actions use practical maintenance and condition rainfall decisions on crop and irrigation system', () => {
  const decline = advisoryRecommendations({ ...state, projectedStorage: 30 }, 'farmer', asOf);
  assert.match(decline.primary, /Reduce pérdidas/);
  assert.match(decline.actions[0], /Si usas tuberías.*fugas/);
  assert.match(decline.actions[1], /Confirma lluvia y humedad.*cultivo y sistema/);
  assert.ok(decline.cards.some(card => /emisores/.test(card.body) && /mismo tiempo/.test(card.body)));
  assert.ok(decline.cards.some(card => /acolchado/.test(card.body) && /compatibles con tu cultivo/.test(card.body)));
  assert.ok(decline.cards.some(card => /no justifica cancelar el riego automáticamente/.test(card.body)));
  const stable = advisoryRecommendations(state, 'farmer', asOf);
  assert.match(stable.actions[0], /Si usas goteo.*caudal de emisores/);
  const noRain = advisoryRecommendations({ ...state, rainfallNext7Days: 0 }, 'farmer', asOf);
  assert.equal(noRain.rainStatus, 'no_rain');
  assert.match(noRain.actions[1], /En aspersión.*horas frescas.*permiten/);
  assert.notEqual(noRain.actions[1], stable.actions[1]);
  assert.ok(noRain.cards[1].sourceIds.includes('agricultura-water-care'));
  assert.match(noRain.cards[1].body, /no demuestra sequía/);
});

test('saved rainfall never becomes upcoming weather after part of the window has passed', () => {
  const localEvening = advisoryRecommendations(state, 'farmer', '2026-11-16T02:00:00Z');
  assert.equal(localEvening.rainfallAvailable, true, 'the daily forecast is dated in Mexico City, where it is still November 15');
  const followingDay = advisoryRecommendations(state, 'farmer', '2026-11-16T12:00:00Z');
  assert.equal(followingDay.weatherAgeDays, 1);
  assert.equal(followingDay.weatherWindowPartlyPast, true);
  assert.equal(followingDay.rainfallAvailable, false);
  assert.match(followingDay.actions[1], /Actualiza el pronóstico/);
  assert.doesNotMatch(followingDay.weatherStatusLabel, /14.7|0 mm/);
  const old = advisoryRecommendations({ ...state, mode: 'historical', forecastOrigin: '2022-06-30' }, 'farmer', '2026-12-01T12:00:00Z');
  assert.equal(old.rainfallAvailable, false, 'recency is evaluated against today, never against the historical map date');
  for (const weatherState of [
    { weatherPeriodStart: null }, { weatherPeriodStart: '2026-11-22', weatherPeriodEnd: '2026-11-21' },
    { weatherPeriodStart: '2026-02-30' }, { weatherPeriodEnd: 'unknown' },
    { weatherRetrievedAt: '2026-11-16T00:00:00Z' }, { rainfallNext7Days: -1 },
  ]) {
    const advice = advisoryRecommendations({ ...state, ...weatherState }, 'farmer', asOf);
    assert.equal(advice.rainfallAvailable, false);
    assert.match(advice.actions[1], /Actualiza el pronóstico/);
  }
});
