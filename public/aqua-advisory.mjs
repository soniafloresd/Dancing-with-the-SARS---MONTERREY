import { labelDate, number, safeUrl, escapeHtml as e } from './aqua-data.mjs';

// Kept in sync with data/advisory/sources.json by the source-contract test.
export const ADVISORY_SOURCES = [
  { id: 'conagua-saving', title: 'CONAGUA · recomendaciones para ahorrar agua', url: 'https://www.conagua.gob.mx/CONAGUA07/contenido/documentos/Recomendaciones%20para%20ahorrar%20el%20agua.pdf' },
  { id: 'sadm-leaks', title: 'SADM · revisión de fugas en instalaciones interiores', url: 'https://express.sadm.gob.mx/SADM/index.jsp?id_html=programas' },
  { id: 'fao-soil-balance', title: 'FAO 56 · balance de agua del suelo y programación del riego', url: 'https://www.fao.org/4/x0490e/x0490e0e.htm' },
  { id: 'fao-effective-rain', title: 'FAO · lluvia efectiva y necesidades de riego', url: 'https://www.fao.org/4/x5560e/x5560e04.htm' },
  { id: 'open-meteo-context', title: 'Open-Meteo · alcance del pronóstico meteorológico', url: 'https://open-meteo.com/en/docs' },
  { id: 'fao-irrigation-maintenance', title: 'FAO · mantenimiento y uniformidad del riego por goteo', url: 'https://www.fao.org/4/W3094E/w3094e05.htm' },
  { id: 'fao-mulch', title: 'FAO 56 · acolchado y evaporación del suelo', url: 'https://www.fao.org/4/x0490e/x0490e0g.htm' },
  { id: 'agricultura-water-care', title: 'Agricultura · fugas y horarios de riego', url: 'https://www.gob.mx/agricultura/articulos/agua-que-alimenta-cuidar-el-recurso-es-cuidar-nuestras-cosechas?idiom=es' },
];
const PROFILES = { citizen: 'En casa', farmer: 'En el campo' };
const SCENARIOS = { persistence: 'persistencia', historical_low: 'cambio histórico bajo (P25)', historical_high: 'cambio histórico alto (P75)' };

export function advisoryRecommendations(state = {}, profile = 'citizen', asOf = new Date().toISOString()) {
  if (!Object.hasOwn(PROFILES, profile)) throw new Error('Unsupported advisory profile');
  const valid = Number.isFinite(state.baselineStorage) && Number.isFinite(state.projectedStorage);
  const delta = valid ? state.projectedStorage - state.baselineStorage : null;
  const direction = delta === null ? 'unavailable' : delta < 0 ? 'decrease' : delta > 0 ? 'increase' : 'constant';
  const now = Date.parse(asOf);
  // The stored daily forecast uses Mexico City calendar dates, not UTC days.
  const today = Number.isFinite(now) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now)) : null;
  const elapsed = (now - Date.parse(state.weatherRetrievedAt)) / 86400000;
  const weatherAgeDays = Number.isFinite(elapsed) && elapsed >= 0 ? Math.floor(elapsed) : null;
  const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const validPeriod = validDay(state.weatherPeriodStart) && validDay(state.weatherPeriodEnd) && state.weatherPeriodStart <= state.weatherPeriodEnd;
  // We receive a saved seven-day total, not a rolling forecast. Once any day
  // in that window has passed, its rain cannot be called upcoming rainfall.
  const weatherWindowPartlyPast = Boolean(validPeriod && today && state.weatherPeriodStart < today);
  const weatherNeedsRefresh = weatherAgeDays === null || weatherAgeDays >= 5 || !validPeriod || weatherWindowPartlyPast;
  const rain = !weatherNeedsRefresh && Number.isFinite(state.rainfallNext7Days) && state.rainfallNext7Days >= 0 ? state.rainfallNext7Days : null;
  const rainStatus = rain === null ? 'unavailable' : rain > 0 ? 'rain' : 'no_rain';
  const scenarioReason = valid ? `El supuesto de ${SCENARIOS[state.scenario] ?? 'exploración'} cambia la referencia ${number(delta, 2)} hm³ en ${number(state.horizon, 0)} días. No describe una tendencia observada ni un nivel crítico.` : 'El escenario no tiene datos suficientes para cuantificar un cambio.';
  const rainReason = weatherNeedsRefresh ? 'Actualiza el pronóstico antes de orientar una decisión con lluvia: la consulta tiene cinco días o más, parte de su ventana ya pasó, sus fechas no son válidas o su antigüedad no puede verificarse. No se reutiliza un acumulado de días pasados como lluvia futura.' : rain === null ? 'No hay un acumulado completo de precipitación para esta ventana.' : `El modelo guardado acumula ${number(rain, 1)} mm del ${labelDate(state.weatherPeriodStart)} al ${labelDate(state.weatherPeriodEnd)}; es una celda de modelo, no lluvia medida en la parcela o jardín.`;
  const cards = profile === 'citizen' ? [
    { id: direction === 'decrease' ? 'household-loss-review' : 'household-routine',
      title: direction === 'decrease' ? 'Prioriza revisar pérdidas en casa' : 'Mantén una rutina de uso eficiente',
      body: direction === 'decrease' ? 'Revisa grifos y tuberías y atiende las fugas que encuentres. Compara tu consumo con recibos anteriores para detectar cambios que merezcan revisión.' : 'Cierra el grifo mientras te enjabonas y procura duchas breves. Son hábitos útiles aunque el escenario conserve o aumente el volumen de referencia.',
      reason: scenarioReason, sourceIds: ['conagua-saving', 'sadm-leaks'] },
    { id: rain === null ? 'garden-rain-unknown' : rain > 0 ? 'garden-after-rain' : 'garden-needs-review',
      title: rain === null ? 'Comprueba el tiempo antes de planear el jardín' : rain > 0 ? 'Revisa la necesidad de riego después de la lluvia' : 'Riega según la necesidad de las plantas',
      body: rain > 0 ? 'Observa lo que realmente llueva y la humedad del jardín antes de repetir el riego habitual. El pronóstico no asegura que toda esa lluvia llegue al suelo.' : 'Comprueba la necesidad real del jardín y evita regar superficies pavimentadas. La ausencia de lluvia en una salida del modelo no demuestra sequía.',
      reason: rainReason, sourceIds: ['conagua-saving', 'open-meteo-context'] },
    { id: 'household-meter', title: 'Usa el consumo de tu vivienda como evidencia',
      body: 'Si el recibo sube de forma inusual, SADM aconseja revisar si el medidor indica consumo cuando todas las llaves están cerradas y buscar posibles fugas interiores.',
      reason: 'El volumen de una presa no revela el consumo ni el estado de la instalación de tu vivienda.', sourceIds: ['sadm-leaks'] },
  ] : [
    { id: direction === 'decrease' ? 'irrigation-plan-review' : 'field-water-balance',
      title: direction === 'decrease' ? 'Primero, corrige las pérdidas del sistema' : 'Comprueba que el agua se reparta de forma uniforme',
      body: 'Si usas tuberías, revisa fugas en uniones y conexiones. En goteo, compara el agua que entregan varios emisores durante el mismo tiempo y revisa los tapados según el manual del equipo.',
      reason: `${scenarioReason} Una diferencia de caudal puede indicar obstrucción o presión desigual; no demuestra por sí sola cuánta agua necesita el cultivo.`, sourceIds: ['fao-irrigation-maintenance', 'agricultura-water-care'] },
    { id: rain === null ? 'field-rain-unknown' : rain > 0 ? 'effective-rain-review' : 'field-monitoring',
      title: rain === null ? 'Actualiza la lluvia antes de cambiar el riego' : rain > 0 ? 'Comprueba la lluvia antes de reprogramar' : 'Revisa el horario para reducir evaporación',
      body: rain > 0 ? 'Mide lo que llueva y revisa la humedad del suelo antes de reprogramar, según la etapa del cultivo y tu sistema. El pronóstico no justifica cancelar el riego automáticamente.' : rain === null ? 'Consulta un pronóstico actualizado y mide humedad del suelo; conserva el calendario técnico hasta revisar esas condiciones. Esta demo no determina una lámina ni un calendario de riego.' : 'Si usas aspersión y el cultivo lo permite, prefiere horas frescas y revisa el viento antes de regar. Una salida sin lluvia no demuestra sequía ni autoriza aumentar la lámina.',
      reason: rainReason, sourceIds: ['fao-effective-rain', 'fao-soil-balance', 'open-meteo-context', ...(rain === 0 ? ['agricultura-water-care', 'fao-irrigation-maintenance'] : [])] },
    { id: 'crop-demand', title: 'Conserva humedad con cobertura adecuada',
      body: 'Evalúa acolchado o residuos vegetales si son compatibles con tu cultivo, suelo y manejo sanitario. Revisa la humedad bajo la cobertura antes de ajustar el riego.',
      reason: 'La cobertura puede reducir evaporación del suelo; el efecto depende del material y la superficie cubierta. No se promete un porcentaje de ahorro. Esta demo no determina una lámina ni un calendario de riego ni una asignación de agua.', sourceIds: ['fao-mulch', 'fao-soil-balance'] },
  ];
  const primary = profile === 'citizen'
    ? ({ decrease: 'Prioriza detectar y reparar fugas.', increase: 'Mantén el ahorro, aunque las reservas suban.', constant: 'Haz del ahorro una rutina diaria.', unavailable: 'Cuida el agua mientras consultas datos actualizados.' })[direction]
    : ({ decrease: 'Reduce pérdidas antes de ajustar el riego.', increase: 'Mantén la eficiencia, aunque el escenario aumente las reservas.', constant: 'Mantén un riego uniforme y limita las pérdidas.', unavailable: 'Revisa tu sistema mientras consigues datos locales.' })[direction];
  const actions = profile === 'citizen'
    ? direction === 'decrease'
      ? ['Busca fugas en llaves y tuberías.', 'Compara tu consumo con el recibo anterior.']
      : ['Cierra la llave mientras te enjabonas.', rain > 0 ? 'Revisa la humedad del jardín después de la lluvia.' : 'Riega el jardín solo cuando lo necesite.']
    : [direction === 'decrease' || direction === 'unavailable'
      ? 'Si usas tuberías, revisa fugas en uniones y conexiones.'
      : 'Si usas goteo, compara el caudal de emisores para detectar diferencias.',
    rain > 0 ? 'Confirma lluvia y humedad antes de reprogramar según cultivo y sistema.'
      : rain === 0 ? 'En aspersión, prioriza horas frescas si cultivo y sistema lo permiten.'
        : 'Actualiza el pronóstico y revisa humedad antes de reprogramar el riego.'];
  const weatherStatusLabel = rain === null ? 'Lluvia: hace falta una previsión vigente.' : `Lluvia prevista: ${number(rain, 1)} mm · ${labelDate(state.weatherPeriodStart)}–${labelDate(state.weatherPeriodEnd)}.`;
  return { profile, direction, delta, rainfallAvailable: rain !== null, rainStatus, weatherAgeDays, weatherNeedsRefresh, weatherWindowPartlyPast, weatherStatusLabel, primary, actions, cards };
}

let instance = 0;
export function createAdvisory(container, { forecastState = {}, storage = { observations: [], sources: [] }, reservoirs = [] } = {}) {
  if (!container) throw new Error('Advisory requires a container');
  const id = `aq-advisory-${++instance}`;
  let state = structuredClone(forecastState ?? {}), profile = 'citizen', destroyed = false;
  const sourceMap = new Map(ADVISORY_SOURCES.map(source => [source.id, source]));
  const sourceLink = source => safeUrl(source?.url) ? `<a href="${e(source.url)}" target="_blank" rel="noopener noreferrer">${e(source.title ?? source.id)} ↗</a>` : '';
  function render() {
    if (destroyed) return;
    const hadFocus = container.contains(document.activeElement) ? document.activeElement?.dataset.advisoryProfile : null;
    const moreOpen = Boolean(container.querySelector('.aq-advisory-more')?.open);
    const advice = advisoryRecommendations(state, profile);
    const reservoir = reservoirs.find(area => area.id === state.reservoirId);
    const record = (storage.observations ?? []).find(row => row.areaId === state.reservoirId && row.date === state.storageDate && row.variable === 'storage');
    const officialSource = (storage.sources ?? []).find(source => source.id === record?.sourceId);
    const measured = Number.isFinite(state.baselineStorage);
    const dateLabel = state.storageDate ? `${labelDate(state.storageDate)}${state.storageGranularity === 'month' ? ' · día no especificado' : ''}` : 'sin registro';
    const age = Number.isFinite(state.inputAgeDays) ? `${number(state.inputAgeDays, 0)} días respecto al origen de exploración` : 'antigüedad no disponible';
    const mainSource = sourceMap.get(profile === 'citizen' ? 'conagua-saving' : 'fao-irrigation-maintenance');
    container.innerHTML = `<section class="aq-advisory" aria-labelledby="${id}-title"><div class="aq-advisory-profiles" role="group" aria-label="Perspectiva de recomendaciones">${Object.entries(PROFILES).map(([key, label]) => `<button type="button" data-advisory-profile="${key}" aria-pressed="${key === profile}">${label}</button>`).join('')}</div>
      <p class="aq-advisory-selection">${state.mode === 'historical' ? 'Según tu exploración histórica' : 'Según el escenario seleccionado'}${reservoir ? ` · ${e(reservoir.name)}` : ''}</p>
      <div class="aq-advisory-quick" aria-live="polite"><h3 id="${id}-title" data-advisory-primary>${e(advice.primary)}</h3><ol class="aq-advisory-actions">${advice.actions.map(action => `<li>${e(action)}</li>`).join('')}</ol></div>
      ${profile === 'farmer' ? `<p class="aq-advisory-weather-status" data-advisory-weather-status>${e(advice.weatherStatusLabel)}</p>` : ''}
      <p class="aq-advisory-notice">Orientación educativa; no anuncia restricciones ni cortes.</p>
      <div class="aq-advisory-footer"><a class="aq-advisory-official" href="${e(mainSource.url)}" target="_blank" rel="noopener noreferrer">Fuentes oficiales · ${profile === 'citizen' ? 'CONAGUA' : 'FAO'} ↗</a></div>
      <details class="aq-advisory-more" ${moreOpen ? 'open' : ''}><summary>Ver más consejos</summary>
      <div class="aq-advisory-context"><b>${e(reservoir?.name ?? 'Presa seleccionada')}</b><span>${measured ? `${number(state.baselineStorage, 2)} hm³ · registro ${e(dateLabel)}` : 'Sin base de almacenamiento observada'}</span><p>${e(age)}. Origen: ${e(labelDate(state.forecastOrigin))}. ${state.storageGranularity === 'month' ? 'La edad se cuenta desde el cierre usado para ordenar el mes, no desde un día de medición conocido. ' : ''}Este registro no afirma el volumen de hoy ni un porcentaje de llenado.</p>${sourceLink(officialSource)}</div>
      <div class="aq-advisory-cards">${advice.cards.map(card => `<article data-advisory-card="${card.id}"><h4>${e(card.title)}</h4><p>${e(card.body)}</p><details><summary>Fundamento y fuentes</summary><p>${e(card.reason)}</p><div class="aq-advisory-sources">${card.sourceIds.map(sourceId => sourceLink(sourceMap.get(sourceId))).join('')}</div></details></article>`).join('')}</div>
      <p class="aq-advisory-time">Contexto meteorológico independiente: ${e(labelDate(state.weatherPeriodStart))}–${e(labelDate(state.weatherPeriodEnd))}. Consulta guardada: ${e(state.weatherRetrievedAt ?? 'no disponible')}${advice.weatherAgeDays === null ? '' : ` · hace ${advice.weatherAgeDays} días`}. ${advice.weatherNeedsRefresh ? 'Actualiza este pronóstico antes de utilizarlo para una decisión; la orientación no usa su lluvia como vigente. ' : ''}La hora de emisión del modelo no se conoce; no se sustituye por la hora de consulta. Al explorar años pasados, este contexto sigue teniendo sus propias fechas.</p>
      <p class="aq-advisory-limits">La selección de consejos es una regla del proyecto. Los percentiles históricos no son probabilidades de sequía. No anunciamos cortes, restricciones ni niveles críticos; faltan capacidad consistente, operación, demanda y validación del pronóstico.</p></details></section>`;
    if (hadFocus) container.querySelector(`[data-advisory-profile="${hadFocus}"]`)?.focus();
  }
  function click(event) {
    const button = event.target.closest('[data-advisory-profile]');
    if (!button || !container.contains(button) || !Object.hasOwn(PROFILES, button.dataset.advisoryProfile)) return;
    profile = button.dataset.advisoryProfile; render();
  }
  container.addEventListener('click', click); render();
  return { update(forecastState) { state = structuredClone(forecastState ?? {}); render(); },
    destroy() { destroyed = true; container.removeEventListener('click', click); container.replaceChildren(); } };
}
