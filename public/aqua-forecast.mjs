import { labelDate, number, timestamp, selectionEnd, safeUrl, escapeHtml as e } from './aqua-data.mjs';

const DAY = 86400000;
export const FORECAST_AREAS = [{ id: 'cerro-prieto', name: 'Cerro Prieto' }, { id: 'la-boca', name: 'La Boca' }, { id: 'el-cuchillo', name: 'El Cuchillo' }];
const HORIZONS = [30, 60, 90];
const SCENARIOS = { persistence: 'Persistencia', historical_low: 'Cambio histórico bajo · P25', historical_high: 'Cambio histórico alto · P75' };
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
export function createForecast(container, { storage = { observations: [], sources: [] }, weather = null, forecastData = {}, selectedDate, onChange = () => {} } = {}) {
  if (!container) throw new Error('Forecast requires a container');
  const id = `aq-forecast-${++instance}`;
  let selected = { reservoirId: 'la-boca', horizon: 30, scenario: 'persistence', forecastOrigin: selectedDate ?? forecastData.snapshotDate ?? forecastData.generatedAt?.slice(0, 10) ?? new Date().toISOString().slice(0, 10) };
  let state, destroyed = false;
  const sources = [...(storage.sources ?? []), ...(forecastData.sources ?? [])];
  const link = source => safeUrl(source?.url) ? `<a href="${e(source.url)}" target="_blank" rel="noopener noreferrer">${e(source.title ?? source.id)} ↗</a>` : '';
  function render() {
    if (destroyed) return;
    const focused = container.contains(document.activeElement) ? document.activeElement?.dataset.forecastControl : null;
    const climate = forecastData.climate?.areas?.find(area => area.areaId === selected.reservoirId);
    const weatherArea = forecastData.weather?.areas?.find(area => area.areaId === selected.reservoirId);
    const daily = weatherArea?.daily ?? [];
    const week = daily.slice(0, 7);
    const rainfall = week.length === 7 && week.every(row => Number.isFinite(row.precipitation)) ? week.reduce((sum, row) => sum + row.precipitation, 0) : null;
    state = { ...projectStorage(storage.observations ?? [], selected), weatherIssuedAt: forecastData.weather?.modelRunAt ?? null,
      weatherRetrievedAt: forecastData.weather?.retrievedAt ?? null, rainfallNext7Days: rainfall,
      weatherPeriodStart: week[0]?.date ?? null, weatherPeriodEnd: week.at(-1)?.date ?? null,
      weatherSourceId: forecastData.weather?.sourceId ?? null,
      weatherContextIsIndependent: true, historicalWeatherRecords: weather?.observations?.filter(row => row.areaId === selected.reservoirId).length ?? 0 };
    const score = forecastData.backtest?.monthly?.find(row => row.areaId === selected.reservoirId && row.leadMonths === selected.horizon / 30);
    const exactScore = forecastData.backtest?.exactDaily?.find(row => row.areaId === selected.reservoirId && row.horizonDays === selected.horizon);
    const anchorText = state.storageDate ? `${labelDate(state.storageDate)}${state.storageGranularity === 'month' ? ' · día no especificado' : ''}` : 'Sin registro observado anterior';
    const selectedName = FORECAST_AREAS.find(area => area.id === selected.reservoirId)?.name ?? '';
    const controls = `<div class="aq-forecast-controls"><label>Presa<select data-forecast-control="reservoir">${FORECAST_AREAS.map(area => `<option value="${area.id}" ${area.id === selected.reservoirId ? 'selected' : ''}>${area.name}</option>`).join('')}</select></label><label>Horizonte<select data-forecast-control="horizon">${HORIZONS.map(days => `<option value="${days}" ${days === selected.horizon ? 'selected' : ''}>${days} días</option>`).join('')}</select></label><label>Supuesto<select data-forecast-control="scenario">${Object.entries(SCENARIOS).map(([key, label]) => `<option value="${key}" ${key === selected.scenario ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div>`;
    container.innerHTML = `<section class="aq-forecast" aria-labelledby="${id}-title"><header><div><p class="aq-forecast-eyebrow">EXPLORAR LO QUE PODRÍA CAMBIAR</p><h3 id="${id}-title">Persistencia y escenarios</h3></div><span class="aq-forecast-badge">Exploratorio · sin validación operativa</span></header>
      <p class="aq-forecast-intro">Conservar el último volumen es nuestra referencia. Los otros escenarios prolongan cambios históricos de la presa; no predicen cuánto lloverá ni cuánta agua llegará.</p>${controls}
      <div class="aq-forecast-results" aria-live="polite"><article><span>Base oficial · ${e(selectedName)}</span><strong>${number(state.baselineStorage, 2)} <small>hm³</small></strong><p data-forecast-anchor>${e(anchorText)}</p></article><article class="aq-forecast-result"><span>${e(SCENARIOS[selected.scenario])} · ${selected.horizon} días</span><strong data-forecast-value>${number(state.projectedStorage, 2)} <small>hm³</small></strong><p>Fecha objetivo: ${e(labelDate(state.targetDate))}</p></article></div>
      ${scenarioGraphic(storage.observations ?? [], selected, id)}
      <p class="aq-forecast-origin">Origen de la exploración: <b>${e(labelDate(state.forecastOrigin))}</b>. ${state.inputAgeDays === null ? '' : `La base tiene ${state.inputAgeDays} días respecto a este origen${state.storageGranularity === 'month' ? ', contados desde el cierre usado para ordenar el mes' : ''}.`} No afirma el volumen presente.</p>
      <p class="aq-forecast-warning" data-forecast-uncertainty>${e(state.uncertaintyLabel)}.${state.clippedAtZero ? ' El balance hipotético cruza cero: se limita a cero, sin afirmar que la presa se vaciará.' : ''}</p>
      <details class="aq-forecast-method"><summary>Supuestos y error histórico</summary><p>${selected.scenario === 'persistence' ? 'Persistencia: V(t+h) = último volumen observado. El clima no modifica esta cifra.' : `Cambio nominal aplicado: ${number(state.monthlyChange, 2)} hm³/mes, obtenido de ${state.historicalChangeCount} pares mensuales previos al origen. V(t+h) = base + cambio × h/30. Un mes nominal se aproxima a 30 días solo para este ensayo.`}</p><p>P25 y P75 describen la muestra histórica; no son probabilidades futuras, límites de confianza ni escenarios de lluvia. Se excluyen estimaciones oficiales y meses sin registro. No se modelan extracciones, aportaciones, evaporación, vertidos ni capacidad máxima.</p><p data-forecast-backtest>${score?.count ? `Persistencia retrospectiva a ${score.leadMonths} mes${score.leadMonths > 1 ? 'es' : ''} nominal${score.leadMonths > 1 ? 'es' : ''}: ${score.count} pares; MAE ${number(score.mae, 2)} hm³; RMSE ${number(score.rmse, 2)} hm³.` : 'No hay pares mensuales suficientes para calcular un error retrospectivo.'} Los pares se solapan; el día de medición mensual y la fecha original de publicación son desconocidos. Esto no valida horizontes diarios.</p><p>Evaluación exacta a ${selected.horizon} días: ${exactScore?.count ?? 0} pares${exactScore?.count ? `; MAE ${number(exactScore.mae, 2)} hm³` : '; datos insuficientes'}. Las métricas pertenecen al archivo completo, no a una predicción emitida en el pasado.</p></details>
      <section class="aq-forecast-weather" aria-labelledby="${id}-weather"><h4 id="${id}-weather">Tiempo previsto · contexto independiente</h4><p>Consulta: ${e(forecastData.weather?.retrievedAt ?? 'no disponible')}. GFS / Open-Meteo. La API no proporciona aquí la hora de emisión del modelo. ${daily.length ? `Cobertura: ${e(labelDate(daily[0].date))}–${e(labelDate(daily.at(-1).date))}.` : ''} Este panel conserva sus fechas aunque explores otro año; no entra al cálculo de almacenamiento.</p>
      <div class="aq-weather-summary"><strong>${number(rainfall, 1)} <small>mm</small></strong><span>Acumulado de los primeros siete días del pronóstico guardado${week.length ? ` · ${e(labelDate(week[0].date))}–${e(labelDate(week.at(-1).date))}` : ''}. No es lluvia media de cuenca.</span></div>
      <details><summary>Precipitación, temperatura y humedad diarias</summary><div class="aq-forecast-table">${daily.length ? `<table><caption>Modelo meteorológico en un punto; no estación observada.</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Lluvia mm</th><th scope="col">T media °C</th><th scope="col">HR media %</th></tr></thead><tbody>${daily.map(row => `<tr><th scope="row">${e(labelDate(row.date))}</th><td>${number(row.precipitation)}</td><td>${number(row.temperature)}</td><td>${number(row.relativeHumidity, 0)}</td></tr>`).join('')}</tbody></table>` : '<p>Pronóstico meteorológico no disponible. La referencia de persistencia sigue funcionando.</p>'}</div></details></section>
      <details class="aq-forecast-climate"><summary>Referencia histórica ERA5 · ${e(forecastData.climate?.period ?? 'no disponible')}</summary><p>Diez años de referencia de reanálisis, no una normal climatológica de 30 años. Celda de aproximadamente 25 km; no estación ni cuenca. No se usa para asignar probabilidades o convertir lluvia en almacenamiento.</p><div class="aq-forecast-table">${climate?.months?.length ? `<table><caption>Promedio de acumulados mensuales y medias diarias, ${e(forecastData.climate.period)}.</caption><thead><tr><th>Mes</th><th>Lluvia mm/mes</th><th>T °C</th><th>HR %</th><th>Años completos</th></tr></thead><tbody>${climate.months.map(row => `<tr><th scope="row">${new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, row.month - 1, 1)))}</th><td>${number(row.precipitation)}</td><td>${number(row.temperature)}</td><td>${number(row.relativeHumidity, 0)}</td><td>${row.completeYears}</td></tr>`).join('')}</tbody></table>` : '<p>Referencia histórica no disponible en este archivo.</p>'}</div></details>
      <details class="aq-forecast-sources"><summary>Fuentes y límites de este cálculo</summary>${sources.filter(source => state.sourceIds.includes(source.id) || (forecastData.sources ?? []).some(item => item.id === source.id)).map(link).join('')}<p>El archivo de almacenamiento contiene ${forecastData.storageAudit?.total ?? storage.observations?.length ?? 0} registros discontinuos. No se publica una probabilidad de sequía ni un pronóstico hidrológico validado.</p></details></section>`;
    if (focused) container.querySelector(`[data-forecast-control="${focused}"]`)?.focus();
    onChange(structuredClone(state));
  }
  function change(event) {
    const control = event.target.dataset.forecastControl;
    if (control === 'reservoir' && FORECAST_AREAS.some(area => area.id === event.target.value)) selected.reservoirId = event.target.value;
    else if (control === 'horizon' && HORIZONS.includes(Number(event.target.value))) selected.horizon = Number(event.target.value);
    else if (control === 'scenario' && Object.hasOwn(SCENARIOS, event.target.value)) selected.scenario = event.target.value;
    else return;
    render();
  }
  container.addEventListener('change', change);
  render();
  return { setDate(date) { if (!forecastDay(date) || date === selected.forecastOrigin) return; selected.forecastOrigin = date; render(); },
    setReservoir(areaId) { if (!FORECAST_AREAS.some(area => area.id === areaId) || areaId === selected.reservoirId) return; selected.reservoirId = areaId; render(); },
    getState() { return structuredClone(state); }, destroy() { destroyed = true; container.removeEventListener('change', change); container.replaceChildren(); } };
}
