import { combinedStorage, latestAt, labelDate, number, timestamp, timelineDates, qualityLabel, safeUrl, escapeHtml as e } from './aqua-data.mjs';
import { createAquaMap } from './aqua-map.mjs';
import { createStorageChart } from './aqua-chart.mjs';
import { calendarYears, calendarMonths, availableDays, effectiveDate, coverageState, todayUTC, radarAt, radarLayerAt, radarAbsenceMessage } from './aqua-temporal.mjs';
import { createMultivariableChart } from './aqua-multivariable.mjs';
import { createForecast } from './aqua-forecast.mjs';
import { createAdvisory } from './aqua-advisory.mjs';
import { createExperience } from './aqua-experience.mjs';

const $ = id => document.getElementById(id);
const empty = () => ({ status: 'unavailable', sources: [], observations: [], layers: [], warnings: [] });
const state = { reservoirs: [], storage: empty(), sar: empty(), urban: empty(), nisar: empty(), weather: empty(), selected: 'la-boca', dates: [], date: '2022', year: '2022',
  mode: 'years', mapView: 'water', compare: false, beforeDate: '', timer: null, map: null, chart: null, multi: null, forecast: null, advisory: null };
const queryDate = () => effectiveDate(state.date);

async function dataset(url, optional = true) {
  try {
    const response = await fetch(url); if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.observations) || !Array.isArray(data.sources)) throw new Error('Contrato de datos no válido');
    return { ...empty(), ...data };
  } catch (error) { if (!optional) throw error; return { ...empty(), warnings: [`${url}: ${error.message}`] }; }
}
function sourceLink(source, title = source?.title) {
  const url = safeUrl(source?.url);
  return url ? `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(title)} ↗</a>` : e(title ?? 'Fuente no disponible');
}
function stop() { clearInterval(state.timer); state.timer = null; $('play-button').textContent = '▶'; $('play-button').setAttribute('aria-label', 'Reproducir línea temporal'); }
function play() {
  if (state.timer) { stop(); return; }
  if (state.dates.length < 2) return;
  $('play-button').textContent = 'Ⅱ'; $('play-button').setAttribute('aria-label', 'Pausar línea temporal');
  state.timer = setInterval(() => {
    const index = state.dates.indexOf(state.date);
    state.date = state.dates[(index + 1) % state.dates.length]; render();
  }, Number($('play-speed').value));
}
function configureTimeline(preferred = state.date) {
  const entries = state.mode === 'radar' ? state.sar.observations : state.mode === 'nisar' ? state.nisar.layers : state.mode === 'urban' ? state.urban.observations.filter(o => o.variable === 'built_up_area') : null;
  // GIBS is a daily mosaic. Select actual UTC acquisition days while retaining
  // precise source acquisition timestamps in each layer's provenance.
  const allRows = [...state.sar.observations, ...state.storage.observations, ...state.urban.observations, ...state.nisar.layers, ...state.weather.observations];
  state.dates = state.mode === 'years' ? calendarYears() : state.mode === 'months' ? calendarMonths(state.year) : state.mode === 'days' ? availableDays(allRows, state.year)
    : entries ? [...new Set(entries.map(o => state.mode === 'nisar' ? o.date.slice(0, 10) : o.date))].sort((a, b) => timestamp(a) - timestamp(b)) : timelineDates(state.sar, state.storage, state.urban, state.nisar);
  const normalized = state.mode === 'years' ? preferred.slice(0, 4) : state.mode === 'months' ? preferred.slice(0, 7) : preferred;
  state.date = state.dates.includes(normalized) ? normalized : state.dates.filter(date => timestamp(date) <= timestamp(preferred)).at(-1) ?? state.dates[0] ?? state.year;
  state.year = state.date.slice(0, 4);
  $('timeline-year').value = state.year;
  $('master-timeline').max = String(Math.max(0, state.dates.length - 1));
  $('master-timeline').disabled = state.dates.length < 2;
  $('play-button').disabled = state.dates.length < 2;
  $('timeline-start').textContent = labelDate(state.dates[0]); $('timeline-end').textContent = labelDate(state.dates.at(-1));
  const radarDates = [...new Set(state.sar.observations.map(o => o.date))].sort((a, b) => timestamp(a) - timestamp(b));
  $('before-date').innerHTML = radarDates.map(date => `<option value="${e(date)}">${e(labelDate(date))} · UTC</option>`).join('');
  state.beforeDate = radarDates.includes(state.beforeDate) ? state.beforeDate : '';
  $('before-date').value = state.beforeDate;
  $('compare-button').disabled = radarDates.length < 2;
}
function chooseDate(date) {
  stop();
  state.year = date.slice(0, 4);
  if (/^\d{4}$/.test(date)) { state.mode = 'years'; $('timeline-mode').value = 'years'; configureTimeline(date); render(); return; }
  if (!state.dates.includes(date)) { state.mode = 'all'; $('timeline-mode').value = 'all'; configureTimeline(date); }
  if (!state.dates.includes(date)) {
    // A freely requested calendar day is a query position, never a new data row.
    state.dates = [...state.dates, date].sort((a,b)=>timestamp(a)-timestamp(b));
    $('master-timeline').max = String(state.dates.length - 1);
  }
  state.date = date;
  render();
}
function chooseReservoir(id, focus = true) {
  if (state.mapView === 'urban') {
    stop(); state.compare = false; state.mode = 'years'; $('timeline-mode').value = 'years';
    configureTimeline(state.date.slice(0, 4));
  }
  state.mapView = 'water';
  state.selected = id; state.map?.select(id); if (focus) state.map?.focus(id);
  state.multi?.setReservoir(id); state.forecast?.setReservoir(id); render();
}
function renderCards() {
  const focusedArea = $('reservoir-cards').contains(document.activeElement) ? document.activeElement.dataset.area : null;
  $('reservoir-cards').innerHTML = state.reservoirs.map(reservoir => {
    const observation = latestAt(state.storage.observations, reservoir.id, 'storage', queryDate());
    const dateLabel = observation ? `${labelDate(observation.date)}${observation.granularity === 'month' ? ' · día no especificado' : ''}${observation.quality === 'estimated' ? ' · estimación' : ''}` : null;
    const compactDate = observation ? `${labelDate(observation.date)}${observation.quality === 'estimated' ? ' · estim.' : ''}` : 'Sin registro';
    return `<button class="reservoir-card" data-area="${e(reservoir.id)}" aria-pressed="${reservoir.id === state.selected}" aria-label="Explorar ${e(reservoir.name)}"><h3>${e(reservoir.name)}</h3><span class="card-volume">${Number.isFinite(observation?.value) ? `${number(observation.value)} <small>hm³</small>` : '<small>Sin registro</small>'}</span><span class="place">${e(reservoir.region)}</span><span class="card-date"><span class="card-date-full">${observation ? `Registro: ${e(dateLabel)}` : 'Sin registro anterior a esta fecha'}</span><span class="card-date-compact">${e(compactDate)}</span></span></button>`;
  }).join('');
  if ($('reservoir-cards-note')) $('reservoir-cards-note').textContent = 'Volúmenes reportados en hm³. Cada tarjeta conserva su fecha; los registros mensuales no especifican un día.';
  for (const button of $('reservoir-cards').querySelectorAll('button')) {
    button.addEventListener('click', () => chooseReservoir(button.dataset.area));
    if (button.dataset.area === focusedArea) button.focus({ preventScroll: true });
  }
}
function renderSelected() {
  const reservoir = state.reservoirs.find(r => r.id === state.selected); if (!reservoir) return;
  const observation = radarAt(state.sar.observations, reservoir.id, queryDate());
  const measured = Number.isFinite(observation?.value) && !['failed_quality', 'unavailable'].includes(observation?.quality);
  const source = state.sar.sources.find(s => s.id === observation?.sourceId);
  $('selected-name').textContent = reservoir.name; $('selected-region').textContent = reservoir.region;
  $('water-mode-note').textContent = 'Observado · clasificación experimental. Reconstrucción espacial no disponible: falta una relación área–volumen verificada. El volumen no modifica los polígonos.';
  $('surface-title').textContent = 'Agua observada por radar · experimental';
  $('map-label').textContent = state.mapView === 'urban' ? 'MONTERREY · RECTÁNGULO DE ESTUDIO GHSL' : `${reservoir.name.toUpperCase()} · NUEVO LEÓN`;
  $('surface-value').innerHTML = measured ? `${number(observation.value, 2)} <small>km²</small>` : '';
  $('surface-value').closest('.area-metric').hidden = !measured;
  $('surface-date').textContent = observation ? `Adquisición: ${labelDate(observation.date)} · UTC` : '';
  $('surface-date').hidden = !observation;
  $('surface-quality').hidden = !observation;
  $('surface-quality').textContent = observation ? qualityLabel(observation.quality) : 'Sin observación';
  if ($('surface-empty')) {
    $('surface-empty').hidden = measured;
    $('surface-empty').textContent = observation ? 'Esta observación radar no permite medir el agua con suficiente confianza.' : radarAbsenceMessage(state.sar.observations, reservoir.id, queryDate());
  }
  if ($('available-radar-dates')) $('available-radar-dates').hidden = Boolean(observation) || state.mapView === 'urban';
  if ($('radar-available-dates') && state.mapView === 'urban') $('radar-available-dates').hidden = true;
  let sourceMarkup = observation ? `<p>${sourceLink(source)}</p><p>${e(source?.sensor)} · ${e(source?.provider)}</p><p>Resolución nativa: ${e(Array.isArray(source?.resolutionMeters) ? source.resolutionMeters.join(' × ') : source?.resolutionMeters ?? 'No documentada')} m. Espaciado de píxel: ${e(source?.pixelSpacingMeters ?? '—')} m.</p><p>${e(qualityLabel(observation.quality))}. Cobertura válida: ${number(observation.coverageFraction * 100)}%.</p>` : '<p>No hay una adquisición de radar disponible para este momento.</p>';
  if (observation?.quality === 'failed_quality') sourceMarkup += '<p>El clasificador no separa agua con suficiente confianza. Se conserva el radar original; la máscara y su área no se muestran como agua.</p>';
  else if (observation) sourceMarkup += '<p>Agua candidata: puede incluir suelo oscuro, sombras y otros falsos positivos. Sin validación independiente; no usar como medida oficial.</p>';
  if (observation?.flags?.includes('platform_change_from_2022_baseline')) sourceMarkup += '<p>Cambio de plataforma respecto a 2022. La comparación visual entre adquisiciones no constituye una serie de áreas validada.</p>';
  if (safeUrl(observation?.assets?.metadata)) sourceMarkup += `<p><a href="${e(observation.assets.metadata)}" target="_blank" rel="noopener noreferrer">Parámetros y procedencia ↗</a></p>`;
  $('layer-source').innerHTML = sourceMarkup;
  const built = latestAt(state.urban.observations, 'monterrey', 'built_up_area', state.date);
  $('urban-note').textContent = built ? `GHSL · época ${built.date}: ${number(built.value)} km² construidos estimados. Rectángulo de estudio, no límite metropolitano. No mide industria.` : 'Sin época GHSL anterior a esta fecha. No se dibuja una expansión inventada.';
  const context = state.urban.layers.find(layer => layer.id === `satellite-${state.mapView === 'urban' ? 'monterrey' : state.selected}`);
  const baseText = $('basemap').value === 'satellite' ? 'NASA MODIS · 4 nov 2026 · rejilla 250 m' : $('basemap').value === 'streets' ? 'OpenStreetMap · cartografía en línea' : 'Capas locales';
  $('context-caption').textContent = `${baseText}${context && $('layer-satellite').checked ? ` / Sentinel-2 · ${labelDate(context.date)}` : ''} · fondo de contexto fijo, no histórico`;
  if (state.mode === 'nisar' || $('layer-nisar').checked) renderNisar(reservoir);
  if (state.mapView === 'urban') {
    const source = state.urban.sources.find(item=>item.id===built?.sourceId);
    $('selected-name').textContent = 'Monterrey'; $('selected-region').textContent = 'Rectángulo fijo de estudio · no límite administrativo';
    $('surface-title').textContent = 'Superficie construida estimada'; $('surface-value').innerHTML = Number.isFinite(built?.value) ? `${number(built.value,2)} <small>km²</small>` : '';
    $('surface-value').closest('.area-metric').hidden = !Number.isFinite(built?.value);
    $('surface-date').textContent = built ? `Época nominal: ${built.date}` : '';
    $('surface-date').hidden = !built; $('surface-quality').hidden = !built;
    if ($('surface-empty')) { $('surface-empty').hidden = Boolean(built); $('surface-empty').textContent = 'No tenemos una época urbana anterior a esta fecha.'; }
    $('surface-quality').textContent = 'Estimación GHSL · no es industria';
    $('water-mode-note').textContent = 'Cada imagen representa una época real del producto GHSL. No se inventa crecimiento anual ni se transforma superficie construida en actividad industrial.';
    $('layer-source').innerHTML = built ? `<p>${sourceLink(source)}</p><p>GHSL · estimación histórica · rejilla de 100 m</p><p>${e(source?.method??'Suma de superficie construida en el mismo rectángulo de estudio. Las épocas no son fotografías de un día concreto.')}</p>` : '<p>No hay una época GHSL disponible antes de esta fecha.</p>';
  }
}
function renderNisar(reservoir) {
  const layer = radarLayerAt(state.nisar.layers, reservoir.id, queryDate());
  const source = state.nisar.sources.find(item => item.id === layer?.sourceId);
  $('surface-title').textContent = 'NISAR · vista previa oficial';
  $('water-mode-note').textContent = 'Visualización NISAR auténtica. El falso color no es una clasificación de agua; no se deriva área ni volumen de estos RGB.';
  $('surface-value').innerHTML = layer ? 'GCOV <small>RGB</small>' : '';
  $('surface-value').closest('.area-metric').hidden = !layer;
  $('surface-date').textContent = layer ? `Fecha efectiva: ${labelDate(layer.date)} · UTC` : '';
  $('surface-date').hidden = !layer; $('surface-quality').hidden = !layer;
  if ($('surface-empty')) { $('surface-empty').hidden = Boolean(layer); $('surface-empty').textContent = layer ? '' : radarAbsenceMessage(state.nisar.layers, reservoir.id, queryDate()); }
  if ($('available-radar-dates')) $('available-radar-dates').hidden = Boolean(layer);
  $('surface-quality').textContent = 'Visualización · sin área derivada';
  $('layer-source').innerHTML = layer ? `<p>${sourceLink(source)}</p><p>${e(source?.sensor ?? 'NISAR L-band SAR')} · ${e(source?.provider ?? 'NASA GIBS / ASF')}</p><p>Producto de origen: ${e(source?.maturity ?? 'Consultar fuente')}. La visualización RGB no es una medición de retrodispersión ni una máscara de agua.</p><p>Rejilla de visualización GIBS: ${number(source?.visualizationPixelSpacingMeters, 3)} m. La resolución nativa no se infiere de esta imagen. El PNG exportado puede tener un espaciado distinto.</p><p>${e(source?.method ?? '')}</p><p>El color azul también puede corresponder a suelo o arena. No estimamos área a partir de los colores.</p>${safeUrl(layer.metadata) ? `<p><a href="${e(layer.metadata)}" target="_blank" rel="noopener noreferrer">Fecha efectiva y procedencia ↗</a></p>` : ''}` : '<p>Esta presa no tiene una vista previa anterior a la fecha seleccionada. No se sustituye con imágenes de otra fecha sin indicarlo.</p>';
  if (layer) $('context-caption').textContent = `NISAR GCOV · ${labelDate(layer.date)} · vista RGB, sin medición de agua / ${$('context-caption').textContent}`;
}
function render() {
  const hasNisar = state.reservoirs.some(area => radarLayerAt(state.nisar.layers, area.id, queryDate()));
  const nisarDisabled = !hasNisar || state.mode === 'radar' || state.mapView === 'urban';
  if (nisarDisabled) $('layer-nisar').checked = false;
  const isNisar = state.mode === 'nisar' || $('layer-nisar').checked;
  $('layer-water').disabled = isNisar; $('layer-radar').disabled = isNisar;
  $('layer-nisar').disabled = nisarDisabled;
  renderCards(); renderSelected();
  if ($('available-radar-dates')?.hidden && $('radar-available-dates')) {
    $('radar-available-dates').hidden = true;
    $('available-radar-dates').setAttribute('aria-expanded', 'false');
  }
  for (const [id, active] of [['map-view-water', state.mapView === 'water'], ['map-view-urban', state.mapView === 'urban']]) $(id)?.setAttribute('aria-pressed', String(active));
  state.year = state.date.slice(0, 4); $('timeline-year').value = state.year;
  $('requested-date').value = state.date.length >= 10 ? state.date.slice(0, 10) : '';
  $('timeline-date').textContent = labelDate(state.date);
  $('master-timeline').value = String(Math.max(0, state.dates.indexOf(state.date)));
  $('master-timeline').setAttribute('aria-valuetext', labelDate(state.date));
  const precisionNote = state.mode === 'radar' ? 'Fechas reales de adquisición · UTC. Sin interpolación entre imágenes.' : isNisar ? 'Vistas RGB oficiales con fecha efectiva comprobada. Se conserva la última vista anterior por presa; no se deriva área de agua.' : state.mode === 'urban' ? 'Épocas nominales GHSL. Superficie construida estimada; no observaciones diarias.' : 'Registros publicados y fecha de consulta. Cada indicador conserva la fecha de su último registro anterior; una consulta no crea una observación.';
  $('timeline-note').textContent = ['years', 'months', 'days'].includes(state.mode) ? `${state.mode === 'days' ? 'Solo días con datos en este año.' : 'Calendario de consulta, no frecuencia de observación.'} Cada capa conserva su fecha real. ${effectiveDate(state.date) !== state.date ? `Consulta hasta ${labelDate(todayUTC())}.` : ''}` : precisionNote;
  const comparisonKind = state.mapView === 'urban' ? 'urban' : 'water';
  const comparable = comparisonKind === 'urban' ? state.urban.observations.filter(o=>o.variable==='built_up_area'&&o.areaId==='monterrey') : state.sar.observations.filter(o=>o.areaId===state.selected);
  const after = comparisonKind === 'urban' ? latestAt(comparable,'monterrey','built_up_area',queryDate()) : radarAt(comparable,state.selected,queryDate());
  const priorDates = [...new Set(comparable.filter(o => timestamp(o.date) < timestamp(after?.date ?? '')).map(o => o.date))].sort((a, b) => timestamp(a) - timestamp(b));
  $('compare-button').disabled = !priorDates.length || isNisar;
  if (!priorDates.length || isNisar) state.compare = false;
  const usableBefore = row => Number.isFinite(row?.value) && !['failed_quality', 'unavailable'].includes(row.quality);
  if (!priorDates.includes(state.beforeDate)) state.beforeDate = priorDates.find(date => usableBefore(comparable.find(row => row.date === date))) ?? priorDates[0] ?? '';
  const before = comparable.find(row => row.date === state.beforeDate);
  $('before-date').innerHTML = priorDates.map(date => `<option value="${e(date)}">${e(labelDate(date))} · ${comparisonKind==='urban'?'época nominal':usableBefore(comparable.find(row => row.date === date))?'UTC':'máscara rechazada'}</option>`).join('');
  $('compare-explanation').textContent = comparisonKind === 'urban' ? 'Se comparan dos épocas GHSL auténticas en el mismo rectángulo.' : `Se comparan máscaras experimentales de adquisiciones reales; el fondo óptico permanece fijo.${before && !usableBefore(before) ? ' Antes: clasificación rechazada. La ausencia de máscara no significa agua cero.' : ''}`;
  $('before-date').value = state.beforeDate;
  $('compare-button').setAttribute('aria-pressed', String(state.compare));
  for (const id of ['compare-controls', 'compare-caption', 'compare-slider-wrap']) $(id).hidden = !state.compare;
  $('before-label').textContent = `ANTES · ${labelDate(state.beforeDate)}`;
  $('after-label').textContent = `DESPUÉS · ${labelDate(after?.date)}`;
  state.map?.update({ sar: state.sar, urban: state.urban, nisar: state.nisar, date: queryDate(), beforeDate: state.beforeDate, compare: state.compare, comparisonKind,
    layers: { water: state.mapView === 'water' && !isNisar && $('layer-water').checked, radar: false, nisar: isNisar && $('layer-nisar').checked, urban: $('layer-urban').checked, satellite: $('layer-satellite').checked } });
  state.chart?.setDate(state.date);
  state.chart?.setWindow?.(['years', 'months', 'days'].includes(state.mode) ? state.year : null);
  state.multi?.setDate(state.date);
  state.forecast?.setDate(queryDate());
  renderCoverage(isNisar);
  renderTemporalAvailability(isNisar);
  state.experience?.render();
}
function renderTemporalAvailability(isNisar) {
  const radarRows = (isNisar ? state.nisar.layers : state.sar.observations).filter(row => row.areaId === state.selected);
  const radarYears = new Set(radarRows.map(row => row.date.slice(0, 4)));
  const urbanYears = new Set(state.urban.observations.filter(row => row.variable === 'built_up_area').map(row => row.date));
  for (const option of $('timeline-year').options) {
    const availability = [radarYears.has(option.value) ? 'radar' : '', urbanYears.has(option.value) ? 'ciudad' : ''].filter(Boolean);
    option.textContent = `${option.value} · ${availability.join(' + ') || 'sin observación'}`;
    option.dataset.radar = String(radarYears.has(option.value));
    option.dataset.urban = String(urbanYears.has(option.value));
  }
  if ($('timeline-availability')) {
    const year = state.date.slice(0, 4), count = radarRows.filter(row => row.date.startsWith(year)).length;
    $('timeline-availability').textContent = `${year}: ${count ? `${count} ${count === 1 ? 'adquisición radar' : 'adquisiciones radar'}` : 'sin radar'}${urbanYears.has(year) ? ' · época urbana disponible' : ''}.`;
  }
  if ($('radar-available-dates')) {
    const focusedDate = $('radar-available-dates').contains(document.activeElement) ? document.activeElement.dataset.radarDate : null;
    $('radar-available-dates').innerHTML = `<p>Fechas reales de ${isNisar ? 'NISAR' : 'Sentinel-1'} · ${e(state.reservoirs.find(row => row.id === state.selected)?.name)}</p><div class="available-date-list">${[...radarRows].sort((a,b) => timestamp(b)-timestamp(a)).map(row => `<button type="button" class="quiet-button" data-radar-date="${e(row.date)}">${e(labelDate(row.date))}${row.quality === 'failed_quality' ? ' · sin medición de agua' : ''}</button>`).join('') || '<p>No hay adquisiciones publicadas para esta presa.</p>'}</div>`;
    for (const button of $('radar-available-dates').querySelectorAll('[data-radar-date]')) {
      button.addEventListener('click', () => {
        $('radar-available-dates').hidden = true; $('available-radar-dates')?.setAttribute('aria-expanded','false');
        chooseDate(button.dataset.radarDate);
        $('timeline-year').focus({preventScroll:true});
      });
      if (button.dataset.radarDate === focusedDate) button.focus({preventScroll:true});
    }
  }
}
function renderCoverage(isNisar) {
  const records = [
    ['Almacenamiento oficial', latestAt(state.storage.observations, state.selected, 'storage', queryDate()), 'hm³'],
    [isNisar ? 'NISAR · RGB' : 'Sentinel-1 · agua candidata', isNisar ? radarLayerAt(state.nisar.layers, state.selected, queryDate()) : radarAt(state.sar.observations, state.selected, queryDate()), isNisar ? 'Sin área derivada' : 'km²'],
    ['Superficie construida · GHSL', latestAt(state.urban.observations, 'monterrey', 'built_up_area', queryDate()), 'km²'],
    ['Lluvia · reanálisis ERA5', latestAt(state.weather.observations, state.selected, 'precipitation', queryDate()), 'mm/día'],
  ];
  $('coverage-ledger').innerHTML = records.map(([title, row, unit]) => {
    const coverage = coverageState(row, state.date);
    return `<div class="coverage-item ${coverage.status}"><span>${e(title)} · ${e(unit)}</span><strong>${e(row ? labelDate(row.date) : 'Sin datos')}</strong><p>${e(coverage.label)}${row ? ` · ${e(row.quality === 'visualization_only' ? 'Visualización oficial' : qualityLabel(row.quality))}` : ''}</p></div>`;
  }).join('');
  const row = records[state.mapView==='urban'?2:1][1], coverage = coverageState(row, state.date);
  $('map-observation-status').innerHTML = row ? `<span>${state.mapView==='urban'?'GHSL · época':isNisar ? 'NISAR RGB' : 'Radar Sentinel-1'} · ${e(labelDate(row.date))}</span>${coverage.status === 'held' ? `<span class="held-note">${state.mapView==='urban'?'Última época disponible; fecha real indicada.':'Última imagen real de este año.'}</span>` : coverage.status === 'rejected' ? '<span class="held-note">Sin medición fiable de agua</span>' : ''}` : `<span>${state.mapView==='urban'?'Sin época urbana disponible':'Sin observación radar'} · ${e(state.date.slice(0,4))}</span>`;
}
function renderSources() {
  const sources = [...state.storage.sources, ...state.sar.sources, ...state.urban.sources, ...state.nisar.sources];
  $('source-list').innerHTML = `<ul>${sources.map(source => `<li>${sourceLink(source)}<br>${e(source.provider)} · ${e(source.temporalResolution)}${source.sensor ? ` · ${e(source.sensor)}` : ''}${source.resolutionMeters ? ` · resolución nativa ${e(Array.isArray(source.resolutionMeters) ? source.resolutionMeters.join(' × ') : source.resolutionMeters)} m` : ''}${source.maturity ? ` · ${e(source.maturity)}` : ''}<br>${e(source.method ?? '')}</li>`).join('')}<li><a href="https://nasa-gibs.github.io/gibs-api-docs/access-basics/" target="_blank" rel="noopener noreferrer">NASA GIBS · fondo MODIS Terra de contexto ↗</a><br>4 noviembre 2026 · rejilla de visualización 250 m · color verdadero corregido, producto v6.1 STD. Fondo fijo; no se utiliza para clasificar agua.</li></ul>`;
  $('data-limitations').textContent = [...state.storage.warnings, ...state.urban.warnings].join(' ');
  const urban = state.urban.observations.filter(o => o.variable === 'built_up_area').sort((a, b) => timestamp(a) - timestamp(b));
  if (urban.length >= 2) $('urban-story').textContent = `GHSL estima ${number(urban[0].value)} km² construidos en ${urban[0].date} y ${number(urban.at(-1).value)} km² en ${urban.at(-1).date}, dentro del mismo rectángulo de estudio. No equivale a superficie industrial ni demuestra causalidad.`;
}
function showUrban() {
  stop(); state.mapView = 'urban'; state.mode = 'urban'; $('timeline-mode').value = 'urban'; configureTimeline();
  state.compare = false; $('layer-urban').checked = true; state.map?.focus('monterrey'); render();
}
function bind() {
  state.experience = createExperience({
    getContext: () => ({ ...state, mode: state.mapView, currentDate: queryDate(), isNisar: state.mode === 'nisar' || $('layer-nisar').checked }),
    onLatest: () => chooseDate(todayUTC().slice(0, 4)), onCity: showUrban,
    onWater: () => { if (state.mapView === 'urban') chooseReservoir(state.selected); },
    onRetry: () => state.map?.retryLayer('urban'),
  });
  $('map-view-water')?.addEventListener('click', () => chooseReservoir(state.selected));
  $('map-view-urban')?.addEventListener('click', () => {
    stop(); state.mapView = 'urban'; state.compare = false; state.mode = 'years';
    $('timeline-mode').value = 'years'; configureTimeline(state.date.slice(0,4));
    $('layer-urban').checked = true; state.map?.focus('monterrey'); render();
  });
  $('available-radar-dates')?.addEventListener('click', () => {
    const panel = $('radar-available-dates'); if (!panel) return;
    panel.hidden = !panel.hidden; $('available-radar-dates').setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) panel.querySelector('button')?.focus({preventScroll:true});
  });
  $('timeline-year').addEventListener('change', event => { stop(); state.year = event.target.value; state.mode = 'years'; $('timeline-mode').value = 'years'; configureTimeline(state.year); render(); });
  $('requested-date').max = todayUTC();
  $('requested-date').addEventListener('change', event => { if (!event.target.value || event.target.value < '1975-01-01' || event.target.value > todayUTC()) return; chooseDate(event.target.value); });
  $('fit-region').addEventListener('click', () => state.map?.fitRegion());
  $('focus-selected').addEventListener('click', () => state.map?.focus(state.mapView === 'urban' ? 'monterrey' : state.selected));
  $('master-timeline').addEventListener('input', event => { stop(); state.date = state.dates[Number(event.target.value)]; render(); });
  $('timeline-mode').addEventListener('change', event => {
    stop(); state.mode = event.target.value; $('layer-nisar').checked = state.mode === 'nisar';
    if (state.mode === 'urban') { state.mapView = 'urban'; $('layer-urban').checked = true; state.map?.focus('monterrey'); }
    else if (['radar', 'nisar'].includes(state.mode)) { state.mapView = 'water'; state.map?.focus(state.selected); }
    configureTimeline(state.mode === 'nisar' ? state.nisar.layers.map(layer => layer.date).sort().at(-1) ?? state.date : state.date); render();
  });
  $('play-button').addEventListener('click', play);
  $('play-speed').addEventListener('change', () => { if (state.timer) { stop(); play(); } });
  $('compare-button').addEventListener('click', () => { stop(); state.compare = !state.compare; render(); });
  $('before-date').addEventListener('change', event => { state.beforeDate = event.target.value; render(); });
  $('compare-divider').addEventListener('input', event => state.map?.setDivider(Number(event.target.value)));
  for (const id of ['layer-water', 'layer-radar', 'layer-nisar', 'layer-urban', 'layer-satellite']) $(id).addEventListener('change', render);
  $('basemap').addEventListener('change', event => { $('map-error').hidden = true; state.map?.setBase(event.target.value); renderSelected(); });
  $('story-crisis').addEventListener('click', () => {
    stop(); state.mapView = 'water'; state.mode = 'radar'; $('timeline-mode').value = 'radar'; configureTimeline(); state.map?.focus(state.selected);
    state.date = state.dates.find(date => date.startsWith('2022-07-20')) ?? state.dates[0]; state.chart?.setRange?.('2022'); render(); $('explorar').scrollIntoView();
  });
  $('story-alberto').addEventListener('click', () => { chooseDate('2024-06-25'); state.chart?.setRange?.('alberto'); $('storage-chart').scrollIntoView(); });
  $('story-urban').addEventListener('click', () => { showUrban(); $('explorar').scrollIntoView(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
}
async function start() {
  const reservoirsResponse = await fetch('/api/reservoirs'); if (!reservoirsResponse.ok) throw new Error('No se pudieron cargar las presas.');
  state.reservoirs = await reservoirsResponse.json();
  [state.storage, state.sar, state.urban, state.nisar, state.weather] = await Promise.all([dataset('/data/hydrology/storage.json'), dataset('/data/sar/index.json'), dataset('/data/urban/index.json'), dataset('/data/sar/nisar-browse.json'), dataset('/data/hydrology/weather.json')]);
  $('timeline-year').innerHTML = calendarYears().map(year => `<option value="${year}">${year}</option>`).join('');
  $('timeline-mode').querySelector('option[value="nisar"]').disabled = !state.nisar.layers.length;
  configureTimeline(); bind();
  try { state.map = createAquaMap($('aqua-map'), { reservoirs: state.reservoirs, onSelect: id => chooseReservoir(id, false), onLayerStatus: value => state.experience?.setUrbanStatus(value), onError: message => { $('map-error').textContent = message; $('map-error').hidden = false; } }); }
  catch (error) { $('map-error').textContent = error.message; $('map-error').hidden = false; }
  state.chart = createStorageChart($('storage-chart'), { observations: [...state.storage.observations, ...combinedStorage(state.storage.observations)], sources: state.storage.sources, reservoirs: state.reservoirs, onSelectDate: chooseDate });
  state.multi = createMultivariableChart($('multivariable-chart'), { storage:state.storage, weather:state.weather, urban:state.urban, reservoirs:state.reservoirs, selectedDate:state.date, onSelectDate:chooseDate });
  try {
    const response = await fetch('/data/forecast/index.json'); if (!response.ok) throw Error('No se pudo cargar la evidencia del pronóstico.');
    const forecastData = await response.json();
    state.forecast = createForecast($('forecast-module'), { storage:state.storage, weather:state.weather, forecastData, selectedDate:queryDate(), onChange:value=>state.advisory?.update(value) });
  } catch(error) { $('forecast-module').innerHTML = `<p class="empty-message">${e(error.message)} No se generan resultados de reemplazo.</p>`; }
  state.advisory = createAdvisory($('advisory-module'), { forecastState:state.forecast?.getState() ?? {}, storage:state.storage, reservoirs:state.reservoirs });
  renderSources(); render(); state.map?.focus(state.selected);
  const radarDays = new Set(state.sar.observations.map(o => o.date.slice(0, 10))).size;
  $('app-status').textContent = `${state.storage.observations.length} registros oficiales · ${state.sar.observations.length} observaciones Sentinel-1 en ${radarDays} fechas · ${state.urban.observations.filter(o => o.variable === 'built_up_area').length} épocas GHSL · ${state.nisar.layers.length} vistas NISAR. Cobertura parcial; áreas SAR experimentales. NISAR RGB no produce métricas de agua.`;
  $('app-status').dataset.fullStatus = $('app-status').textContent;
  if (!state.storage.observations.length) $('app-status').classList.add('error');
  state.experience?.render();
}
start().catch(error => { $('app-status').textContent = `No se pudo iniciar el explorador: ${error.message} La demo original sigue disponible en “Catálogo NISAR”.`; $('app-status').classList.add('error'); });
