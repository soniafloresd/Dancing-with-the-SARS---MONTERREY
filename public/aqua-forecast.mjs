import { labelDate, number, timestamp, selectionEnd, safeUrl, escapeHtml as e } from './aqua-data.mjs';

const DAY = 86400000;
export const FORECAST_AREAS = [{ id: 'cerro-prieto', name: 'Cerro Prieto' }, { id: 'la-boca', name: 'La Boca' }, { id: 'el-cuchillo', name: 'El Cuchillo' }];
const HORIZONS = [30, 60, 90];
const SCENARIOS = { persistence: 'Predicción base', historical_low: 'Cambio histórico menor', historical_high: 'Cambio histórico mayor' };
const observed = row => row.variable === 'storage' && row.unit === 'hm3' && row.quality === 'observed' && Number.isFinite(row.value) && row.value >= 0;
const monthIndex = date => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
export function forecastDay(date) {
  const time = timestamp(date);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
}
export function quantile(values, p) {
  if (!values.length || p < 0 || p > 1) return null;
  const sorted = [...values].sort((a, b) => a - b), position = (sorted.length - 1) * p;
  const low = Math.floor(position), high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}
function uniqueMonthly(rows, areaId, cutoff = Infinity) {
  const groups = new Map();
  for (const row of rows.filter(row => observed(row) && row.areaId === areaId && /^\d{4}-\d{2}$/.test(row.date) && timestamp(row) <= cutoff)) {
    const key = monthIndex(row.date);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return new Map([...groups].filter(([, records]) => records.length === 1).map(([key, records]) => [key, records[0]]));
}
export function historicalMonthlyChanges(rows, areaId, cutoffDate) {
  const months = uniqueMonthly(rows, areaId, selectionEnd(cutoffDate));
  return [...months].sort(([a], [b]) => a - b).flatMap(([key, target]) => {
    const origin = months.get(key - 1);
    return origin ? [{ originDate: origin.date, targetDate: target.date, change: target.value - origin.value, sourceIds: [...new Set([origin.sourceId, target.sourceId])] }] : [];
  });
}
export function persistenceBacktest(rows) {
  const monthly = [], exactDaily = [];
  for (const area of FORECAST_AREAS) {
    const months = uniqueMonthly(rows, area.id);
    for (const lead of [1, 2, 3]) {
      const pairs = [...months].flatMap(([key, origin]) => {
        if (!Array.from({ length: lead }, (_, i) => months.has(key + i + 1)).every(Boolean)) return [];
        const target = months.get(key + lead);
        return [{ originDate: origin.date, targetDate: target.date, prediction: origin.value, actual: target.value, error: origin.value - target.value,
          sourceIds: [...new Set([origin.sourceId, target.sourceId])] }];
      });
      monthly.push({ areaId: area.id, leadMonths: lead, count: pairs.length, mae: mean(pairs.map(x => Math.abs(x.error))), rmse: pairs.length ? Math.sqrt(mean(pairs.map(x => x.error ** 2))) : null, bias: mean(pairs.map(x => x.error)), pairs });
    }
    const daily = rows.filter(row => observed(row) && row.areaId === area.id && /^\d{4}-\d{2}-\d{2}$/.test(row.date));
    for (const horizonDays of HORIZONS) {
      const errors = daily.flatMap(origin => {
        const targets = daily.filter(target => timestamp(target.date) - timestamp(origin.date) === horizonDays * DAY);
        return targets.length === 1 ? [origin.value - targets[0].value] : [];
      });
      exactDaily.push({ areaId: area.id, horizonDays, count: errors.length, mae: mean(errors.map(Math.abs)), rmse: errors.length ? Math.sqrt(mean(errors.map(x => x ** 2))) : null });
    }
  }
  return { model: 'persistence', monthly, exactDaily, status: 'diagnostic_only',
    limitations: ['Meses nominales con día desconocido; no equivalen a horizontes exactos de 30/60/90 días.', 'Evaluación retrospectiva; no conocemos cuándo estuvo publicado cada registro.', 'Los pares se solapan y representan pocos bloques históricos discontinuos. No son muestras independientes.', 'Se excluyen estimaciones oficiales y huecos; no se calibra una relación meteorológica.'] };
}
export function storageDiagnostics(rows) {
  return { total: rows.length, observed: rows.filter(observed).length, estimated: rows.filter(row => row.quality === 'estimated').length,
    areas: FORECAST_AREAS.map(area => {
      const records = rows.filter(row => row.areaId === area.id);
      return { areaId: area.id, records: records.length, dailyObserved: records.filter(row => observed(row) && row.date.length === 10).length,
        monthlyObserved: records.filter(row => observed(row) && row.date.length === 7).length, latestObservedDate: records.filter(observed).sort((a, b) => timestamp(b) - timestamp(a))[0]?.date ?? null };
    }) };
}
export function projectStorage(rows, { reservoirId, forecastOrigin, horizon = 30, scenario = 'persistence' }) {
  if (!HORIZONS.includes(horizon) || !Object.hasOwn(SCENARIOS, scenario)) throw new Error('Invalid forecast horizon or scenario');
  const day = forecastDay(forecastOrigin);
  const eligible = day ? rows.filter(row => observed(row) && row.areaId === reservoirId && timestamp(row) <= selectionEnd(day)).sort((a, b) => timestamp(b) - timestamp(a)) : [];
  const anchor = eligible[0] ?? null, changes = day ? historicalMonthlyChanges(rows, reservoirId, day) : [];
  const monthlyChange = scenario === 'persistence' ? 0 : changes.length >= 6 ? quantile(changes.map(row => row.change), scenario === 'historical_low' ? .25 : .75) : null;
  const unconstrained = anchor && monthlyChange !== null ? anchor.value + monthlyChange * horizon / 30 : null;
  return { reservoirId, horizon, scenario, baselineStorage: anchor?.value ?? null, storageDate: anchor?.date ?? null,
    storageGranularity: anchor ? anchor.date.length === 7 ? 'month' : 'day' : null, forecastOrigin: day,
    targetDate: day ? new Date(timestamp(day) + horizon * DAY).toISOString().slice(0, 10) : null,
    projectedStorage: unconstrained === null ? null : Math.max(0, unconstrained), monthlyChange, historicalChangeCount: changes.length,
    inputAgeDays: anchor ? Math.floor((timestamp(day) - timestamp(anchor)) / DAY) : null,
    clippedAtZero: unconstrained !== null && unconstrained < 0, sourceIds: [...new Set([anchor?.sourceId, ...changes.flatMap(row => row.sourceIds)].filter(Boolean))],
    uncertaintyLabel: !anchor ? 'Sin registro observado previo' : scenario !== 'persistence' && changes.length < 6 ? 'Muestra insuficiente: se requieren seis cambios mensuales previos' : 'Escenario exploratorio sin probabilidad ni intervalo de confianza; no validado a 30/60/90 días' };
}

let instance = 0;
function scenarioGraphic(rows, selected, id) {
  const colors = { persistence: '#70dbe6', historical_low: '#e5bd78', historical_high: '#b5a7ef' };
  const series = Object.entries(SCENARIOS).map(([key, label]) => ({ key, label, points: HORIZONS.map(horizon => projectStorage(rows, { ...selected, horizon, scenario: key })) }));
  const values = series.flatMap(line => line.points.map(point => point.projectedStorage)).filter(Number.isFinite);
  if (!values.length) return '<p class="aq-forecast-empty">Sin base observada para trazar escenarios.</p>';
  const width = 700, height = 210, left = 70, right = 30, top = 25, bottom = 42;
  const maximum = Math.max(1, ...values) * 1.12;
  const x = horizon => left + (horizon - 30) / 60 * (width - left - right);
  const y = value => height - bottom - value / maximum * (height - top - bottom);
  const lines = series.map(line => {
    const valid = line.points.filter(point => Number.isFinite(point.projectedStorage));
    if (!valid.length) return '';
    return `<path class="aq-forecast-curve" d="${valid.map((point, i) => `${i ? 'L' : 'M'}${x(point.horizon)},${y(point.projectedStorage)}`).join(' ')}" stroke="${colors[line.key]}" ${line.key === 'persistence' ? '' : 'stroke-dasharray="5 5"'}/>${valid.map(point => `<circle cx="${x(point.horizon)}" cy="${y(point.projectedStorage)}" r="4" fill="${colors[line.key]}"><title>${e(line.label)} · ${point.horizon} días: ${number(point.projectedStorage, 2)} hm³</title></circle>`).join('')}`;
  }).join('');
  return `<figure class="aq-forecast-graphic"><figcaption>Cómo cambian los supuestos a 30, 60 y 90 días</figcaption><svg viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-graph-title ${id}-graph-desc"><title id="${id}-graph-title">Persistencia y escenarios históricos de almacenamiento</title><desc id="${id}-graph-desc">Tres líneas exploratorias en hm³, sin banda de confianza. P25 y P75 son cambios mensuales históricos, no probabilidades futuras. Los escenarios sin muestra suficiente no se dibujan.</desc>${[0, maximum / 2, maximum].map(value => `<line x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}" class="aq-forecast-grid"/><text x="${left - 10}" y="${y(value) + 4}" text-anchor="end">${number(value, 1)}</text>`).join('')}<text x="${left}" y="12">hm³</text>${HORIZONS.map(horizon => `<text x="${x(horizon)}" y="${height - 15}" text-anchor="middle">${horizon} días</text>`).join('')}<line x1="${x(selected.horizon)}" x2="${x(selected.horizon)}" y1="${top}" y2="${height - bottom}" class="aq-forecast-selected"/>${lines}</svg><div class="aq-forecast-legend">${series.map(line => `<span><i style="background:${colors[line.key]}"></i>${e(line.label)}</span>`).join('')}</div><p>Los percentiles pueden quedar del mismo lado de la persistencia. Las líneas ilustran supuestos; no unen observaciones ni delimitan una probabilidad.</p></figure>`;
}
// Sum only the latest observed records when all three share an actual period.
export function latestOfficialSnapshot(rows, cutoffDate) {
  const records = FORECAST_AREAS.map(area => rows.filter(row => observed(row) && row.areaId === area.id && timestamp(row) <= selectionEnd(cutoffDate))
    .sort((a, b) => timestamp(b) - timestamp(a))[0] ?? null);
  const complete = records.every(Boolean);
  const samePeriod = complete && new Set(records.map(row => `${row.date}|${row.granularity ?? (row.date.length === 7 ? 'month' : 'day')}`)).size === 1;
  return { records, date: samePeriod ? records[0].date : null, total: samePeriod ? records.reduce((sum, row) => sum + row.value, 0) : null };
}

export function createForecast(container, { storage = { observations: [], sources: [] }, weather = null, forecastData = {}, officialContext = {}, selectedDate, currentDate = new Date().toISOString().slice(0, 10), onChange = () => {} } = {}) {
  if (!container) throw new Error('Forecast requires a container');
  const id = `aq-forecast-${++instance}`;
  const currentOrigin = forecastDay(currentDate) ?? new Date().toISOString().slice(0, 10);
  let historicalOrigin = forecastDay(selectedDate) ?? currentOrigin;
  if (historicalOrigin > currentOrigin) historicalOrigin = currentOrigin;
  let selected = { reservoirId: 'la-boca', horizon: 30, scenario: 'persistence', forecastOrigin: currentOrigin };
  let mode = 'current', state, destroyed = false;
  const sources = [...(storage.sources ?? []), ...(forecastData.sources ?? [])];
  const rows = storage.observations ?? [];
  const link = source => safeUrl(source?.url) ? `<a href="${e(source.url)}" target="_blank" rel="noopener noreferrer">${e(source.title ?? source.id)} ↗</a>` : '';
  const shortLink = source => safeUrl(source?.url) ? `<a href="${e(source.url)}" target="_blank" rel="noopener noreferrer">${e((source.title ?? source.id).split(/\s[—–]\s/)[0])}</a>` : '';
  function render() {
    if (destroyed) return;
    // A stored volume is never silently moved to today's date. Each current
    // scenario starts on that reservoir's actual latest observed record.
    const latestSnapshot = latestOfficialSnapshot(rows, currentOrigin);
    if (mode === 'current') selected.forecastOrigin = forecastDay(latestSnapshot.records.find(row => row?.areaId === selected.reservoirId)?.date) ?? currentOrigin;
    const active = container.contains(document.activeElement) ? document.activeElement : null;
    const focusedControl = active?.dataset.forecastControl, focusedMode = active?.dataset.forecastMode;
    const methodOpen = Boolean(container.querySelector('.aq-forecast-method')?.open);
    const climate = forecastData.climate?.areas?.find(area => area.areaId === selected.reservoirId);
    const daily = forecastData.weather?.areas?.find(area => area.areaId === selected.reservoirId)?.daily ?? [];
    const week = daily.slice(0, 7);
    const rainfall = week.length === 7 && week.every(row => Number.isFinite(row.precipitation)) ? week.reduce((sum, row) => sum + row.precipitation, 0) : null;
    let projection = projectStorage(rows, selected);
    const usedReferenceFallback = Number.isFinite(projection.baselineStorage) && !Number.isFinite(projection.projectedStorage);
    if (usedReferenceFallback) {
      selected.scenario = 'persistence';
      projection = projectStorage(rows, selected);
    }
    state = { ...projection, mode, usedReferenceFallback, consultationDate: currentOrigin,
      observationAgeDays: projection.storageDate ? Math.floor((timestamp(currentOrigin) - timestamp(projection.storageDate)) / DAY) : null,
      targetHasPassed: mode === 'current' && Boolean(projection.targetDate && projection.targetDate < currentOrigin),
      weatherIssuedAt: forecastData.weather?.modelRunAt ?? null,
      weatherRetrievedAt: forecastData.weather?.retrievedAt ?? null, rainfallNext7Days: rainfall,
      weatherPeriodStart: week[0]?.date ?? null, weatherPeriodEnd: week.at(-1)?.date ?? null,
      weatherSourceId: forecastData.weather?.sourceId ?? null,
      weatherContextIsIndependent: true, historicalWeatherRecords: weather?.observations?.filter(row => row.areaId === selected.reservoirId).length ?? 0 };
    const snapshot = mode === 'current' ? latestSnapshot : latestOfficialSnapshot(rows, selected.forecastOrigin);
    const score = forecastData.backtest?.monthly?.find(row => row.areaId === selected.reservoirId && row.leadMonths === selected.horizon / 30);
    const exactScore = forecastData.backtest?.exactDaily?.find(row => row.areaId === selected.reservoirId && row.horizonDays === selected.horizon);
    const anchorText = state.storageDate ? `${labelDate(state.storageDate)}${state.storageGranularity === 'month' ? ' · día no especificado' : ''}` : 'Sin registro observado anterior';
    const selectedName = FORECAST_AREAS.find(area => area.id === selected.reservoirId)?.name ?? '';
    const anchorRecord = rows.find(row => observed(row) && row.areaId === selected.reservoirId && row.date === state.storageDate);
    const anchorSource = sources.find(source => source.id === anchorRecord?.sourceId);
    const availableScenarios = Object.entries(SCENARIOS).filter(([key]) => key === 'persistence' || Number.isFinite(projectStorage(rows, { ...selected, scenario: key }).projectedStorage));
    const operationalEvents = mode === 'current' ? (officialContext.operationalEvents ?? []).filter(event => event.areaId === selected.reservoirId && event.type === 'announced_transfer' && event.publishedAt?.slice(0, 10) <= currentOrigin && event.publishedAt?.slice(0, 10) >= (state.storageDate ?? '') && Number.isFinite(event.announcedVolumeHm3) && safeUrl(event.sourceUrl)) : [];
    const hasBase = Number.isFinite(state.baselineStorage), hasProjection = Number.isFinite(state.projectedStorage);
    const delta = hasBase && hasProjection ? state.projectedStorage - state.baselineStorage : null;
    const trend = delta === null ? 'Información insuficiente' : delta < 0 ? 'Bajarían en este escenario' : delta > 0 ? 'Subirían en este escenario' : 'Se mantendrían sin cambio';
    const snapshotSources = [...new Set(snapshot.records.filter(Boolean).map(row => row.sourceId))].map(sourceId => sources.find(source => source.id === sourceId)).filter(Boolean);
    const reservesText = snapshot.total !== null
      ? `Al ${e(labelDate(snapshot.date))}, las tres presas registraban <b>${number(snapshot.total, 1)} hm³</b>${snapshotSources.length ? ` según ${snapshotSources.map(shortLink).filter(Boolean).join(' y ')}` : ''}.`
      : 'No hay un corte completo y de la misma fecha de las tres presas para sumar sus reservas.';
    const scenarioText = hasProjection
      ? `Para ${e(selectedName)}, ${selected.scenario === 'persistence' ? 'la predicción base es' : 'aplicar cambios mensuales históricos daría'} <b>${number(state.projectedStorage, 1)} hm³ a ${selected.horizon} días ${mode === 'current' ? 'de su registro' : 'del corte histórico'}</b>.${selected.scenario === 'persistence' ? ' Es una referencia que mantiene el volumen observado; no incorpora operación ni lluvia.' : ''}`
      : `No hay información suficiente para cuantificar este escenario de ${e(selectedName)} a ${selected.horizon} días.`;
    const controls = `<div class="aq-forecast-controls"><label>Presa<select data-forecast-control="reservoir">${FORECAST_AREAS.map(area => `<option value="${area.id}" ${area.id === selected.reservoirId ? 'selected' : ''}>${area.name}</option>`).join('')}</select></label><label>Horizonte<select data-forecast-control="horizon">${HORIZONS.map(days => `<option value="${days}" ${days === selected.horizon ? 'selected' : ''}>${days} días</option>`).join('')}</select></label><label>Modelo o escenario<select data-forecast-control="scenario">${availableScenarios.map(([key, label]) => `<option value="${key}" ${key === selected.scenario ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div>`;
    container.innerHTML = `<section class="aq-forecast" aria-labelledby="${id}-title"><header><h3 id="${id}-title">Predicción de almacenamiento</h3><span class="aq-forecast-badge">Modelo exploratorio</span></header>
      <div class="aq-forecast-modes" role="group" aria-label="Tipo de exploración">${[['current', 'Pronóstico actual'], ['historical', 'Exploración histórica']].map(([key, label]) => `<button type="button" data-forecast-mode="${key}" aria-pressed="${mode === key}">${label}</button>`).join('')}</div>
      <p class="aq-forecast-mode-note">${mode === 'current' ? 'Partimos del último registro oficial incluido de cada presa. El horizonte cuenta desde su fecha, aunque cambies el año del mapa.' : 'Exploración del pasado: usamos solo los registros anteriores al corte elegido.'}</p>
      ${mode === 'historical' ? `<label class="aq-forecast-date">Fecha de corte histórica<input type="date" data-forecast-control="date" value="${e(historicalOrigin)}" max="${currentOrigin}"></label>` : ''}${controls}
      <div class="aq-forecast-main" aria-live="polite"><div class="aq-forecast-results"><article><span>Último registro · ${e(selectedName)}</span><strong>${hasBase ? `${number(state.baselineStorage, 1)} <small>hm³</small>` : 'Sin registro'}</strong><p data-forecast-anchor>${e(anchorText)}</p>${anchorSource ? `<p class="aq-forecast-record-source" data-forecast-record-source>Dato oficial · ${shortLink(anchorSource)}</p>` : ''}</article><article class="aq-forecast-result"><span data-forecast-prediction-label>${selected.scenario === 'persistence' ? `Predicción base a ${selected.horizon} días` : e(trend)}</span><strong data-forecast-value>${hasProjection ? `${number(state.projectedStorage, 1)} <small>hm³</small>` : 'Sin estimación'}</strong><p>A ${selected.horizon} días ${mode === 'current' ? 'del registro' : 'del corte'} · ${e(labelDate(state.targetDate))}</p></article></div>
      <p class="aq-forecast-confidence" data-forecast-uncertainty>${!hasBase ? 'Sin registro observado previo.' : !hasProjection ? 'Datos históricos insuficientes para este escenario.' : 'Confianza no estimada · no es un pronóstico validado.'}</p></div>
      ${usedReferenceFallback ? '<p class="aq-forecast-stale" data-forecast-fallback>Este período no tiene suficientes cambios mensuales. Usamos la predicción base con el último registro oficial disponible para ese corte.</p>' : ''}
      ${mode === 'historical' && !hasBase && latestSnapshot.records.some(row => row?.areaId === selected.reservoirId) ? '<button class="aq-forecast-recover" type="button" data-forecast-mode="current" data-forecast-current-recovery>Ver predicción con datos oficiales recientes</button>' : ''}
      ${operationalEvents.map(event => `<p class="aq-forecast-stale" data-forecast-operation>CONAGUA anunció un trasvase de ${number(event.announcedVolumeHm3, 0)} hm³ desde El Cuchillo el ${e(labelDate(event.publishedAt.slice(0, 10)))}. Esta predicción no incorpora ese cambio operativo; no conocemos aquí el volumen ejecutado. <a href="${e(safeUrl(event.sourceUrl))}" target="_blank" rel="noopener noreferrer">Comunicado oficial ↗</a></p>`).join('')}
      <p class="aq-forecast-answer" data-forecast-summary>${reservesText} ${scenarioText} Faltan demanda, operación y otras fuentes para saber si alcanzará para toda Monterrey. Consulta avisos oficiales y cuida el agua.</p>
      ${state.targetHasPassed ? '<p class="aq-forecast-stale" data-forecast-stale>Esta fecha objetivo ya pasó. Necesitamos registros más recientes para explorar el futuro desde hoy.</p>' : ''}
      <p class="aq-forecast-origin">${mode === 'current' ? `Consulta: ${e(labelDate(currentOrigin))}. ${state.observationAgeDays === null ? 'No hay registro observado disponible.' : `Registro de hace ${state.observationAgeDays} días; no es una medición en tiempo real.`}` : `Origen histórico: ${e(labelDate(state.forecastOrigin))}. ${state.inputAgeDays === null ? '' : `La base es de ${state.inputAgeDays} días antes.`}`}${state.storageGranularity === 'month' ? ' Días contados desde el cierre usado para ordenar el mes; el día de medición es desconocido.' : ''}</p>
      <details class="aq-forecast-method" ${methodOpen ? 'open' : ''}><summary>¿Cómo calculamos esto?</summary>
      <p>${selected.scenario === 'persistence' ? 'Persistencia: V(t+h) = último volumen observado. El clima no modifica esta cifra.' : `Cambio nominal aplicado: ${number(state.monthlyChange, 2)} hm³/mes, obtenido de ${state.historicalChangeCount} pares mensuales previos al origen. V(t+h) = base + cambio × h/30. Un mes nominal se aproxima a 30 días solo para este ensayo.`}</p>
      <p>Los escenarios menor y mayor usan P25 y P75 de los cambios mensuales históricos: no son probabilidades futuras ni intervalos de confianza. Se excluyen estimaciones oficiales y meses sin registro. No se modelan extracciones, aportaciones, evaporación, vertidos ni capacidad máxima.${state.clippedAtZero ? ' El balance hipotético cruza cero: se limita a cero, sin afirmar que la presa se vaciará.' : ''}</p>
      ${scenarioGraphic(rows, selected, id)}
      <div class="aq-forecast-table"><table><caption>Último registro observado de cada presa al corte de consulta; solo se suman fechas y precisiones iguales.</caption><thead><tr><th scope="col">Presa</th><th scope="col">Fecha publicada</th><th scope="col">Volumen hm³</th></tr></thead><tbody>${FORECAST_AREAS.map((area, i) => `<tr><th scope="row">${area.name}</th><td>${e(labelDate(snapshot.records[i]?.date))}</td><td>${snapshot.records[i] ? number(snapshot.records[i].value, 3) : 'No disponible'}</td></tr>`).join('')}</tbody></table></div>
      <p data-forecast-backtest>${score?.count ? `Persistencia retrospectiva a ${score.leadMonths} mes${score.leadMonths > 1 ? 'es' : ''} nominal${score.leadMonths > 1 ? 'es' : ''}: ${score.count} pares; MAE ${number(score.mae, 2)} hm³; RMSE ${number(score.rmse, 2)} hm³.` : 'No hay pares mensuales suficientes para calcular un error retrospectivo.'} Los pares se solapan; el día de medición mensual y la fecha original de publicación son desconocidos. Esto no valida horizontes diarios.</p><p>Evaluación exacta a ${selected.horizon} días: ${exactScore?.count ?? 0} pares${exactScore?.count ? `; MAE ${number(exactScore.mae, 2)} hm³` : '; datos insuficientes'}. Las métricas pertenecen al archivo completo, no a una predicción emitida en el pasado.</p>
      <section class="aq-forecast-weather" aria-labelledby="${id}-weather"><h4 id="${id}-weather">Tiempo previsto · contexto independiente</h4><p>Consulta guardada: ${e(forecastData.weather?.retrievedAt ?? 'no disponible')}. GFS / Open-Meteo. La API no proporciona aquí la hora de emisión del modelo. ${daily.length ? `Cobertura: ${e(labelDate(daily[0].date))}–${e(labelDate(daily.at(-1).date))}.` : ''} Este panel conserva sus fechas aunque explores otro año; no entra al cálculo de almacenamiento.</p>
      <div class="aq-weather-summary"><strong>${number(rainfall, 1)} <small>mm</small></strong><span>Acumulado de los primeros siete días del pronóstico guardado${week.length ? ` · ${e(labelDate(week[0].date))}–${e(labelDate(week.at(-1).date))}` : ''}. No es lluvia media de cuenca.</span></div>
      <details><summary>Precipitación, temperatura y humedad diarias</summary><div class="aq-forecast-table">${daily.length ? `<table><caption>Modelo meteorológico en un punto; no estación observada.</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Lluvia mm</th><th scope="col">T media °C</th><th scope="col">HR media %</th></tr></thead><tbody>${daily.map(row => `<tr><th scope="row">${e(labelDate(row.date))}</th><td>${number(row.precipitation)}</td><td>${number(row.temperature)}</td><td>${number(row.relativeHumidity, 0)}</td></tr>`).join('')}</tbody></table>` : '<p>Pronóstico meteorológico no disponible. La referencia de persistencia sigue funcionando.</p>'}</div></details></section>
      <details class="aq-forecast-climate"><summary>Referencia histórica ERA5 · ${e(forecastData.climate?.period ?? 'no disponible')}</summary><p>Diez años de referencia de reanálisis, no una normal climatológica de 30 años. Celda de aproximadamente 25 km; no estación ni cuenca. No se usa para asignar probabilidades o convertir lluvia en almacenamiento.</p><div class="aq-forecast-table">${climate?.months?.length ? `<table><caption>Promedio de acumulados mensuales y medias diarias, ${e(forecastData.climate.period)}.</caption><thead><tr><th>Mes</th><th>Lluvia mm/mes</th><th>T °C</th><th>HR %</th><th>Años completos</th></tr></thead><tbody>${climate.months.map(row => `<tr><th scope="row">${new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, row.month - 1, 1)))}</th><td>${number(row.precipitation)}</td><td>${number(row.temperature)}</td><td>${number(row.relativeHumidity, 0)}</td><td>${row.completeYears}</td></tr>`).join('')}</tbody></table>` : '<p>Referencia histórica no disponible en este archivo.</p>'}</div></details>
      <div class="aq-forecast-sources"><h4>Fuentes y límites</h4>${sources.filter(source => state.sourceIds.includes(source.id) || snapshotSources.some(item => item.id === source.id) || (forecastData.sources ?? []).some(item => item.id === source.id)).map(link).join('')}<p>El archivo contiene ${forecastData.storageAudit?.total ?? rows.length} registros discontinuos. No se publica una probabilidad de sequía ni un pronóstico hidrológico validado.</p></div></details></section>`;
    if (focusedControl) container.querySelector(`[data-forecast-control="${focusedControl}"]`)?.focus();
    else if (focusedMode) container.querySelector(`[data-forecast-mode="${focusedMode}"]`)?.focus();
    onChange(structuredClone(state));
  }
  function change(event) {
    const control = event.target.dataset.forecastControl;
    if (control === 'reservoir' && FORECAST_AREAS.some(area => area.id === event.target.value)) selected.reservoirId = event.target.value;
    else if (control === 'horizon' && HORIZONS.includes(Number(event.target.value))) selected.horizon = Number(event.target.value);
    else if (control === 'scenario' && Object.hasOwn(SCENARIOS, event.target.value)) selected.scenario = event.target.value;
    else if (control === 'date' && mode === 'historical' && forecastDay(event.target.value) && event.target.value <= currentOrigin) selected.forecastOrigin = historicalOrigin = forecastDay(event.target.value);
    else return;
    render();
  }
  function click(event) {
    const button = event.target.closest('[data-forecast-mode]');
    if (!button || !container.contains(button) || !['current', 'historical'].includes(button.dataset.forecastMode)) return;
    mode = button.dataset.forecastMode;
    selected.forecastOrigin = mode === 'current' ? currentOrigin : historicalOrigin;
    render();
  }
  container.addEventListener('change', change);
  container.addEventListener('click', click);
  render();
  return { setDate(date) { const day = forecastDay(date); if (!day || day === historicalOrigin || day > currentOrigin) return; historicalOrigin = day; if (mode === 'historical') { selected.forecastOrigin = day; render(); } },
    setReservoir(areaId) { if (!FORECAST_AREAS.some(area => area.id === areaId) || areaId === selected.reservoirId) return; selected.reservoirId = areaId; render(); },
    getState() { return structuredClone(state); }, destroy() { destroyed = true; container.removeEventListener('change', change); container.removeEventListener('click', click); container.replaceChildren(); } };
}
