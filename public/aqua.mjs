import { combinedStorage, latestAt, labelDate, number, timestamp, qualityLabel, safeUrl, escapeHtml as e } from './aqua-data.mjs';
import { createAquaMap } from './aqua-map.mjs';
import { createStorageChart } from './aqua-chart.mjs';
import { observationCatalog, availableSelection, coverageState, radarAt, radarLayerAt } from './aqua-temporal.mjs';
import { createMultivariableChart } from './aqua-multivariable.mjs';
import { createForecast } from './aqua-forecast.mjs';
import { createAdvisory } from './aqua-advisory.mjs';
import { createExperience } from './aqua-experience.mjs';

const $ = id => document.getElementById(id);
const empty = () => ({ status: 'unavailable', sources: [], observations: [], layers: [], warnings: [] });
const state = { reservoirs: [], storage: empty(), sar: empty(), urban: empty(), nisar: empty(), weather: empty(), selected: 'la-boca', dates: [], date: '', year: '',
  mode: 'radar', mapView: 'water', compare: false, beforeDate: '', timer: null, map: null, chart: null, multi: null, forecast: null, advisory: null };
const queryDate = () => state.date;
const catalog = (mode=state.mode) => observationCatalog({...state, mode, areaId:state.selected});
const activeObservation = () => catalog().rows.find(row=>row.date===state.date) ?? null;

// Keep the radar investigation separate from the city and storage calendars.
let lastRadar;
function restoreComparison({beforeDate, compare, divider}) {
  const day = beforeDate?.slice(0,10);
  state.beforeDate = state.dates.find(date => date.slice(0,10) === day && day < state.date.slice(0,10)) ?? '';
  state.compare = Boolean(compare && state.beforeDate);
  $('compare-divider').value = divider ?? '50';
  state.map?.setDivider(Number($('compare-divider').value));
}
function syncExplorer() {
  if (state.mode !== 'radar' || !state.date) return;
  const divider = $('compare-divider').value;
  lastRadar = {date:state.date, beforeDate:state.beforeDate, compare:state.compare, divider};
  const query = new URLSearchParams(window.location.search);
  const queryBefore=query.get('compare'), dayBefore=query.get('date');
  query.set('area', state.selected);
  query.set('date', state.date.slice(0,10));
  query.set('compare', state.compare ? state.beforeDate.slice(0,10) : 'none');
  if (query.get('compare')!==queryBefore || query.get('date')!==dayBefore) query.delete('baseline');
  query.set('view', $('radar-details').open && $('layer-radar').checked ? 'radar' : 'satellite');
  query.set('divider', divider);
  if (!query.has('lang')) query.set('lang', 'es');
  $('back-to-explorer').href = $('return-investigation').href = '/explorer.html?' + query;
}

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
  if (state.dates.indexOf(state.date) === state.dates.length - 1) {
    state.date=state.dates[0]; render();
  }
  $('play-button').textContent = 'Ⅱ'; $('play-button').setAttribute('aria-label', 'Pausar línea temporal');
  state.timer = setInterval(() => {
    const index = state.dates.indexOf(state.date);
    if (index >= state.dates.length - 1) { stop(); return; }
    state.date = state.dates[index + 1]; render();
    if (index + 1 === state.dates.length - 1) stop();
  }, Number($('play-speed').value));
}
function configureTimeline(preferred = state.date) {
  const available = catalog();
  state.dates = available.dates;
  state.date = availableSelection(state.dates,preferred);
  state.year = state.date.slice(0, 4);
  $('timeline-mode').value = state.mode;
  $('timeline-year').innerHTML = available.years.map(year=>`<option value="${year}">${year}</option>`).join('');
  $('timeline-year').value = state.year;
  $('timeline-year').disabled = !available.years.length;
  $('master-timeline').max = String(Math.max(0, state.dates.length - 1));
  $('master-timeline').disabled = state.dates.length < 2;
  $('play-button').disabled = state.dates.length < 2;
  $('timeline-start').textContent = labelDate(state.dates[0]); $('timeline-end').textContent = labelDate(state.dates.at(-1));
}
function chooseDate(date, requestedMode) {
  const mode = requestedMode ?? [state.mode,'storage','radar','urban','nisar'].find(kind=>catalog(kind).dates.includes(date));
  if (!mode || !catalog(mode).dates.includes(date)) return false;
  const enteringNisar=mode==='nisar' && state.mode!=='nisar';
  stop(); state.mode=mode; state.mapView=mode==='urban'?'urban':'water'; state.compare=false;
  if(enteringNisar)$('layer-nisar').checked=true;
  configureTimeline(date);
  if (mode === 'radar' && lastRadar) restoreComparison(lastRadar);
  render(); return true;
}
function selectDataDate(date) {
  // Basic exploration keeps its map source: a published volume is not a radar acquisition.
  return chooseDate(date, document.body.dataset.experience === 'advanced' ? undefined : state.mode);
}
function chooseLayer(mode, preferred, focus=true) {
  if (!['radar','nisar','urban','storage'].includes(mode)) return;
  const enteringNisar=mode==='nisar' && state.mode!=='nisar';
  stop(); state.mode=mode; state.mapView=mode==='urban'?'urban':'water'; state.compare=false;
  if(enteringNisar)$('layer-nisar').checked=true;
  const saved = mode === 'radar' && preferred === undefined ? lastRadar : null;
  configureTimeline(preferred ?? saved?.date ?? state.date);
  if (saved) restoreComparison(saved);
  render();
  if (focus) state.map?.focus(mode==='urban'?'monterrey':state.selected);
}
function chooseReservoir(id, focus = true) {
  if (!state.reservoirs.some(row=>row.id===id)) return;
  const mode=state.mode==='urban'?'radar':state.mode;
  state.selected=id; state.map?.select(id);
  state.multi?.setReservoir(id); state.forecast?.setReservoir(id);
  chooseLayer(mode,undefined,focus);
}
function renderCards() {
  const focusedArea = $('reservoir-cards').contains(document.activeElement) ? document.activeElement.dataset.area : null;
  $('reservoir-cards').innerHTML = state.reservoirs.map(reservoir => {
    const observation = latestAt(state.storage.observations, reservoir.id, 'storage', queryDate());
    const dateLabel = observation ? `${labelDate(observation.date)}${observation.granularity === 'month' ? ' · día no especificado' : ''}${observation.quality === 'estimated' ? ' · estimación' : ''}` : null;
    const compactDate = observation ? `${labelDate(observation.date)}${observation.quality === 'estimated' ? ' · estim.' : ''}` : 'Sin registro';
    const volume = Number.isFinite(observation?.value) ? number(observation.value, 2) : null;
    const description = volume ? `${qualityLabel(observation.quality)}${observation.granularity === 'month' ? ' · día no especificado' : ''}` : 'Sin registro anterior a esta fecha';
    return `<button class="reservoir-card" data-area="${e(reservoir.id)}" aria-pressed="${reservoir.id === state.selected}" aria-description="${e(description)}"><h3>${e(reservoir.name)}</h3><span class="card-volume">${volume ? `${volume} <small>hm³</small>` : '<small>Sin registro</small>'}</span><span class="place">${e(reservoir.region)}</span><span class="card-date"><span class="card-date-full">${observation ? `Registro: ${e(dateLabel)}` : 'Sin registro anterior a esta fecha'}</span><span class="card-date-compact">${e(compactDate)}</span></span></button>`;
  }).join('');
  if ($('reservoir-cards-note')) $('reservoir-cards-note').textContent = 'Volúmenes reportados en hm³. Cada tarjeta conserva su fecha; los registros mensuales no especifican un día.';
  for (const button of $('reservoir-cards').querySelectorAll('button')) {
    button.addEventListener('click', () => chooseReservoir(button.dataset.area));
    if (button.dataset.area === focusedArea) button.focus({ preventScroll: true });
  }
}
function renderSelected() {
  const reservoir = state.reservoirs.find(r => r.id === state.selected); if (!reservoir) return;
  const observation = state.mode === 'radar' ? radarAt(state.sar.observations, reservoir.id, queryDate()) : null;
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
    $('surface-empty').textContent = observation ? 'Esta observación radar no permite medir el agua con suficiente confianza.' : 'No hay observaciones de esta capa para esta presa. Elige otra capa disponible.';
  }
  if ($('available-radar-dates')) $('available-radar-dates').hidden = Boolean(observation) || state.mapView === 'urban';
  if ($('radar-available-dates') && state.mapView === 'urban') $('radar-available-dates').hidden = true;
  let sourceMarkup = observation ? `<p>${sourceLink(source)}</p><p>${e(source?.sensor)} · ${e(source?.provider)}</p><p>Resolución nativa: ${e(Array.isArray(source?.resolutionMeters) ? source.resolutionMeters.join(' × ') : source?.resolutionMeters ?? 'No documentada')} m. Espaciado de píxel: ${e(source?.pixelSpacingMeters ?? '—')} m.</p><p>${e(qualityLabel(observation.quality))}. Cobertura válida: ${number(observation.coverageFraction * 100)}%.</p>` : '<p>No hay una adquisición de radar disponible para este momento.</p>';
  if (observation?.quality === 'failed_quality') sourceMarkup += '<p>El clasificador no separa agua con suficiente confianza. Se conserva el radar original; la máscara y su área no se muestran como agua.</p>';
  else if (observation) sourceMarkup += '<p>Agua candidata: puede incluir suelo oscuro, sombras y otros falsos positivos. Sin validación independiente; no usar como medida oficial.</p>';
  if (observation?.flags?.includes('platform_change_from_2022_baseline')) sourceMarkup += '<p>Cambio de plataforma respecto a 2022. La comparación visual entre adquisiciones no constituye una serie de áreas validada.</p>';
  if (safeUrl(observation?.assets?.metadata)) sourceMarkup += `<p><a href="${e(observation.assets.metadata)}" target="_blank" rel="noopener noreferrer">Parámetros y procedencia ↗</a></p>`;
  $('layer-source').innerHTML = sourceMarkup;
  const built = state.mode === 'urban' ? activeObservation() : null;
  $('urban-note').textContent = built ? `GHSL · época ${built.date}: ${number(built.value)} km² construidos estimados. Rectángulo de estudio, no límite metropolitano. No mide industria.` : 'Sin época GHSL anterior a esta fecha. No se dibuja una expansión inventada.';
  const context = state.urban.layers.find(layer => layer.id === `satellite-${state.mapView === 'urban' ? 'monterrey' : state.selected}`);
  const baseText = $('basemap').value === 'satellite' ? 'NASA MODIS · 4 nov 2026 · rejilla 250 m' : $('basemap').value === 'streets' ? 'OpenStreetMap · cartografía en línea' : 'Capas locales';
  $('context-caption').textContent = `${baseText}${context && $('layer-satellite').checked ? ` / Sentinel-2 · ${labelDate(context.date)}` : ''} · fondo de contexto fijo, no histórico`;
  if (state.mode === 'nisar') renderNisar(reservoir);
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
  if (state.mode === 'storage') {
    const row=activeObservation(), source=state.storage.sources.find(item=>item.id===row?.sourceId);
    $('surface-title').textContent='Volumen oficial almacenado';
    $('surface-value').innerHTML=row?`${number(row.value,2)} <small>hm³</small>`:'';
    $('surface-value').closest('.area-metric').hidden=!row;
    $('surface-date').textContent=row?`Registro: ${labelDate(row.date)}${row.granularity==='month'?' · día no especificado':''}`:'';
    $('surface-date').hidden=!row; $('surface-quality').hidden=!row;
    $('surface-quality').textContent=qualityLabel(row?.quality);
    $('surface-empty').hidden=Boolean(row);
    $('available-radar-dates').hidden=Boolean(row);
    $('water-mode-note').textContent='El volumen es un registro oficial. El mapa solo ubica la presa: no hay una máscara de agua asociada a esta fecha ni se convierte volumen en superficie.';
    $('layer-source').innerHTML=row?`<p>${sourceLink(source)}</p><p>${e(qualityLabel(row.quality))}. ${row.granularity==='month'?'Registro mensual; se desconoce el día de medición.':'Se conserva la fecha publicada.'}</p>`:'<p>No hay registros de almacenamiento para esta presa.</p>';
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
  if ($('surface-empty')) { $('surface-empty').hidden = Boolean(layer); $('surface-empty').textContent = layer ? '' : 'No hay una vista NISAR procesada para esta presa. Elige otra capa disponible.'; }
  if ($('available-radar-dates')) $('available-radar-dates').hidden = Boolean(layer);
  $('surface-quality').textContent = 'Visualización · sin área derivada';
  $('layer-source').innerHTML = layer ? `<p>${sourceLink(source)}</p><p>${e(source?.sensor ?? 'NISAR L-band SAR')} · ${e(source?.provider ?? 'NASA GIBS / ASF')}</p><p>Producto de origen: ${e(source?.maturity ?? 'Consultar fuente')}. La visualización RGB no es una medición de retrodispersión ni una máscara de agua.</p><p>Rejilla de visualización GIBS: ${number(source?.visualizationPixelSpacingMeters, 3)} m. La resolución nativa no se infiere de esta imagen. El PNG exportado puede tener un espaciado distinto.</p><p>${e(source?.method ?? '')}</p><p>El color azul también puede corresponder a suelo o arena. No estimamos área a partir de los colores.</p>${safeUrl(layer.metadata) ? `<p><a href="${e(layer.metadata)}" target="_blank" rel="noopener noreferrer">Fecha efectiva y procedencia ↗</a></p>` : ''}` : '<p>Esta presa no tiene una vista previa anterior a la fecha seleccionada. No se sustituye con imágenes de otra fecha sin indicarlo.</p>';
  if (layer) $('context-caption').textContent = `NISAR GCOV · ${labelDate(layer.date)} · vista RGB, sin medición de agua / ${$('context-caption').textContent}`;
}
function render() {
  const isNisar = state.mode === 'nisar';
  $('explore-title').textContent=state.mode==='urban'?'Cómo ha crecido Monterrey':state.mode==='storage'?'El volumen publicado de tus presas':'El agua vista desde el espacio';
  const evolution=document.querySelector('.map-evolution');
  if(evolution){evolution.href=state.mode==='urban'?'#ciudad':'#entender';evolution.textContent=state.mode==='urban'?'Entender el crecimiento urbano ↗':'Ver evolución del volumen ↗';}
  $('layer-water').disabled = state.mode !== 'radar'; $('layer-radar').disabled = state.mode !== 'radar';
  $('layer-nisar').disabled = !isNisar;
  if(!isNisar)$('layer-nisar').checked=false;
  $('layer-urban').disabled = state.mode !== 'urban';
  renderCards(); renderSelected();
  if ($('available-radar-dates')?.hidden && $('radar-available-dates')) {
    $('radar-available-dates').hidden = true;
    $('available-radar-dates').setAttribute('aria-expanded', 'false');
  }
  for (const [id, active] of [['map-view-water', state.mapView === 'water'], ['map-view-urban', state.mapView === 'urban']]) $(id)?.setAttribute('aria-pressed', String(active));
  state.year = state.date.slice(0, 4); $('timeline-year').value = state.year;
  $('timeline-date').textContent = labelDate(state.date);
  $('master-timeline').value = String(Math.max(0, state.dates.indexOf(state.date)));
  $('master-timeline').setAttribute('aria-valuetext', labelDate(state.date));
  $('timeline-note').textContent = state.mode === 'radar' ? 'Adquisiciones Sentinel-1 reales · UTC. Los intervalos sin imágenes no se rellenan.' : isNisar ? 'Vistas NISAR procesadas, con su fecha efectiva. No derivamos área ni volumen de estas imágenes.' : state.mode === 'urban' ? 'Solo épocas GHSL disponibles. El satélite de fondo es contexto de 2026, no una fotografía histórica.' : 'Fechas publicadas de almacenamiento. Los registros mensuales no especifican el día; el fondo del mapa no cambia con el volumen.';
  const comparisonKind = state.mapView === 'urban' ? 'urban' : 'water';
  const comparable = catalog().rows;
  const after = activeObservation();
  const rawRadar=state.mode==='radar' && after && (!Number.isFinite(after.value)||['failed_quality','unavailable'].includes(after.quality)||!after.assets?.maskGeojson);
  const priorDates = [...new Set(comparable.filter(o => timestamp(o.date) < timestamp(after?.date ?? '')).map(o => o.date))].sort((a, b) => timestamp(a) - timestamp(b));
  const canCompare=['radar','urban'].includes(state.mode) && priorDates.length>0;
  $('compare-button').disabled = !canCompare;
  if (!canCompare || (state.mode === 'radar' && !priorDates.includes(state.beforeDate))) state.compare = false;
  const usableBefore = row => Number.isFinite(row?.value) && !['failed_quality', 'unavailable'].includes(row.quality);
  if (!priorDates.includes(state.beforeDate)) state.beforeDate = priorDates.find(date => usableBefore(comparable.find(row => row.date === date))) ?? priorDates[0] ?? '';
  const before = comparable.find(row => row.date === state.beforeDate);
  $('before-date').innerHTML = priorDates.map(date => `<option value="${e(date)}">${e(labelDate(date))} · ${comparisonKind==='urban'?'época nominal':usableBefore(comparable.find(row => row.date === date))?'UTC':'máscara rechazada'}</option>`).join('');
  $('compare-explanation').textContent = comparisonKind === 'urban' ? 'Se comparan dos épocas GHSL auténticas en el mismo rectángulo.' : `Se comparan adquisiciones reales; el fondo óptico permanece fijo.${before && !usableBefore(before) ? ' Antes: radar original, sin medición fiable de agua.' : ''}${rawRadar ? ' Después: radar original, sin medición fiable de agua.' : ''}`;
  $('before-date').value = state.beforeDate;
  $('compare-button').setAttribute('aria-pressed', String(state.compare));
  for (const id of ['compare-controls', 'compare-caption', 'compare-slider-wrap']) $(id).hidden = !state.compare;
  $('before-label').textContent = `${comparisonKind==='urban'?'MONTERREY EN':'ANTES ·'} ${labelDate(state.beforeDate)}`;
  $('after-label').textContent = `${comparisonKind==='urban'?'MONTERREY EN':'DESPUÉS ·'} ${labelDate(after?.date)}`;
  if ($('urban-comparison-change')) {
    $('urban-comparison-change').hidden=!(state.compare && state.mode==='urban' && before && after);
    $('urban-comparison-change').textContent=before && after ? `Monterrey en ${before.date} vs. Monterrey en ${after.date}: ${number(before.value,1)} → ${number(after.value,1)} km² construidos estimados. Cambio: ${after.value-before.value>=0?'+':''}${number(after.value-before.value,1)} km² · GHSL, mismo rectángulo de estudio.`:'';
  }
  if ($('map-legend')) $('map-legend').textContent=state.mode==='urban'?'Verde: superficie construida estimada (GHSL). Fondo: imagen Sentinel-2 de 2026.':state.mode==='storage'?'Marcador: ubicación de la presa. El mapa no representa el volumen almacenado.':isNisar?'NISAR: vista radar RGB, sin clasificación de agua.':rawRadar?'Radar original · sin medición fiable. Los tonos oscuros no equivalen necesariamente a agua.':'Cian: agua candidata experimental. Fondo óptico fijo de 2026.';
  state.map?.update({ sar: state.sar, urban: state.urban, nisar: state.nisar, date: queryDate(), beforeDate: state.beforeDate, compare: state.compare, comparisonKind,
    layers: { water: state.mode === 'radar' && $('layer-water').checked, radar: false, nisar: isNisar && $('layer-nisar').checked, urban: state.mode==='urban' && $('layer-urban').checked, satellite: $('layer-satellite').checked } });
  state.chart?.setDate(state.date);
  state.chart?.setWindow?.(state.year || null);
  state.multi?.setDate(state.date);
  state.forecast?.setDate(queryDate());
  renderCoverage(isNisar);
  renderTemporalAvailability(isNisar);
  state.experience?.render();
  syncExplorer();
}
function renderTemporalAvailability(isNisar) {
  const {rows,dates}=catalog();
  if ($('observation-date')) {
    $('observation-date').innerHTML=rows.filter(row=>row.date.startsWith(state.year)).map(row=>`<option value="${e(row.date)}">${e(labelDate(row.date))}${row.quality==='failed_quality'?' · sin medición fiable':row.granularity==='month'?' · mensual':row.quality==='estimated'&&state.mode==='storage'?' · estimación oficial':''}</option>`).join('');
    $('observation-date').value=state.date; $('observation-date').disabled=!dates.length;
  }
  const labels={radar:'Radar Sentinel-1',nisar:'Radar NISAR',urban:'Ciudad · GHSL',storage:'Volumen oficial'};
  for(const option of $('timeline-mode').options) {
    const count=catalog(option.value).dates.length;
    option.disabled=!count;
    option.textContent=`${labels[option.value] ?? option.value}${count?'':' · sin datos'}`;
  }
  if ($('timeline-availability')) {
    $('timeline-availability').textContent = dates.length ? `${state.mode==='urban'?'Época':'Registro'} ${dates.indexOf(state.date)+1} de ${dates.length} disponibles · ${state.mode==='urban'?'Monterrey':state.reservoirs.find(row=>row.id===state.selected)?.name}. El recorrido avanza solo por datos reales.` : 'Sin registros de esta capa. Selecciona otra capa disponible.';
  }
  if ($('radar-available-dates')) {
    $('available-radar-dates').textContent='Ver capas disponibles';
    $('radar-available-dates').innerHTML=`<div class="available-date-list">${Object.entries(labels).filter(([mode])=>catalog(mode).dates.length).map(([mode,label])=>`<button type="button" class="quiet-button" data-available-layer="${mode}">${label}</button>`).join('')}</div>`;
    for(const button of $('radar-available-dates').querySelectorAll('[data-available-layer]')) button.addEventListener('click',()=>chooseLayer(button.dataset.availableLayer));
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
  const row=activeObservation();
  $('map-observation-status').innerHTML = row ? `<span>${state.mode==='urban'?'GHSL · época':state.mode==='storage'?'Registro oficial':isNisar ? 'NISAR RGB' : 'Radar Sentinel-1'} · ${e(labelDate(row.date))}</span>${row.quality==='failed_quality'?'<span class="held-note">Radar original · sin medición fiable</span>':state.mode==='storage'?'<span>Mapa de ubicación; sin máscara de agua</span>':''}` : '<span>Sin observación de esta capa</span>';
}
function renderSources() {
  const sources = [...state.storage.sources, ...state.sar.sources, ...state.urban.sources, ...state.nisar.sources];
  $('source-list').innerHTML = `<ul>${sources.map(source => `<li>${sourceLink(source)}<br>${e(source.provider)} · ${e(source.temporalResolution)}${source.sensor ? ` · ${e(source.sensor)}` : ''}${source.resolutionMeters ? ` · resolución nativa ${e(Array.isArray(source.resolutionMeters) ? source.resolutionMeters.join(' × ') : source.resolutionMeters)} m` : ''}${source.maturity ? ` · ${e(source.maturity)}` : ''}<br>${e(source.method ?? '')}</li>`).join('')}<li><a href="https://nasa-gibs.github.io/gibs-api-docs/access-basics/" target="_blank" rel="noopener noreferrer">NASA GIBS · fondo MODIS Terra de contexto ↗</a><br>4 noviembre 2026 · rejilla de visualización 250 m · color verdadero corregido, producto v6.1 STD. Fondo fijo; no se utiliza para clasificar agua.</li></ul>`;
  $('data-limitations').textContent = [...state.storage.warnings, ...state.urban.warnings].join(' ');
  const urban = state.urban.observations.filter(o => o.variable === 'built_up_area').sort((a, b) => timestamp(a) - timestamp(b));
  if (urban.length >= 2) $('urban-story').textContent = `GHSL estima ${number(urban[0].value)} km² construidos en ${urban[0].date} y ${number(urban.at(-1).value)} km² en ${urban.at(-1).date}, dentro del mismo rectángulo de estudio. No equivale a superficie industrial ni demuestra causalidad.`;
}
function showUrban() {
  $('layer-urban').checked = true; $('layer-satellite').checked=true;
  chooseLayer('urban',catalog('urban').dates.includes(state.date)?state.date:catalog('urban').dates.at(-1));
}
function showLatestOfficial() {
  const latest = latestAt(state.storage.observations.filter(row => row.quality === 'observed'), state.selected, 'storage', new Date().toISOString().slice(0, 10));
  if (!latest) return;
  stop();
  if (state.mode === 'urban') chooseLayer('radar');
  state.chart?.setRange('archive');
  state.chart?.setDate(latest.date);
  $('entender')?.scrollIntoView();
}
function bind() {
  state.experience = createExperience({
    getContext: () => ({ ...state, mode: state.mode, currentDate: queryDate(), isNisar: state.mode === 'nisar' }),
    onLatest: showLatestOfficial, onCity: showUrban,
    onWater: () => {},
    onRetry: () => state.map?.retryLayer('urban'),
  });
  $('map-view-water')?.addEventListener('click', () => chooseLayer('radar'));
  $('map-view-urban')?.addEventListener('click', showUrban);
  $('explore-water-story')?.addEventListener('click',()=>{chooseLayer('radar');$('explorar').scrollIntoView();});
  $('explore-city-story')?.addEventListener('click',()=>{showUrban();$('explorar').scrollIntoView();});
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href="#entender"]');
    if (!link || state.mode !== 'urban' || event.defaultPrevented || event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    chooseLayer('radar');
    state.chart?.setRange('archive');
    $('entender').scrollIntoView();
  });
  $('available-radar-dates')?.addEventListener('click', () => {
    const panel = $('radar-available-dates'); if (!panel) return;
    panel.hidden = !panel.hidden; $('available-radar-dates').setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) panel.querySelector('button')?.focus({preventScroll:true});
  });
  $('timeline-year').addEventListener('change', event => { if(!catalog().years.includes(event.target.value))return; const date=state.dates.filter(item=>item.startsWith(event.target.value)).at(-1); if(date)chooseDate(date,state.mode); });
  $('observation-date')?.addEventListener('change',event=>chooseDate(event.target.value,state.mode));
  $('fit-region').addEventListener('click', () => state.map?.fitRegion());
  $('focus-selected').addEventListener('click', () => state.map?.focus(state.mapView === 'urban' ? 'monterrey' : state.selected));
  $('master-timeline').addEventListener('input', event => { const date=state.dates[Number(event.target.value)]; if(date){stop();state.date=date;render();} });
  $('timeline-mode').addEventListener('change', event => {
    if(event.target.value==='urban')showUrban(); else chooseLayer(event.target.value);
  });
  $('play-button').addEventListener('click', play);
  $('play-speed').addEventListener('change', () => { if (state.timer) { stop(); play(); } });
  $('compare-button').addEventListener('click', () => { stop(); state.compare = !state.compare; render(); });
  $('before-date').addEventListener('change', event => { state.beforeDate = event.target.value; render(); });
  $('compare-divider').addEventListener('input', event => {
    state.map?.setDivider(Number(event.target.value));
    syncExplorer();
  });
  $('radar-details').addEventListener('toggle', syncExplorer);
  for (const id of ['layer-water', 'layer-radar', 'layer-nisar', 'layer-urban', 'layer-satellite']) $(id).addEventListener('change', render);
  $('basemap').addEventListener('change', event => { $('map-error').hidden = true; state.map?.setBase(event.target.value); renderSelected(); });
  $('story-crisis').addEventListener('click', () => {
    chooseLayer('radar','2022'); chooseDate(catalog('radar').dates.find(date=>date.startsWith('2022-07-20')),'radar'); state.chart?.setRange?.('2022'); $('explorar').scrollIntoView();
  });
  $('story-alberto').addEventListener('click', () => {
    stop();
    if (state.mode === 'urban') chooseLayer('radar');
    selectDataDate('2024-06-25'); state.chart?.setRange('alberto'); state.chart?.setDate('2024-06-25'); $('storage-chart').scrollIntoView();
  });
  $('story-urban').addEventListener('click', () => { showUrban(); $('explorar').scrollIntoView(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
}
async function start() {
  const reservoirsResponse = await fetch('/api/reservoirs'); if (!reservoirsResponse.ok) throw new Error('No se pudieron cargar las presas.');
  state.reservoirs = await reservoirsResponse.json();
  [state.storage, state.sar, state.urban, state.nisar, state.weather] = await Promise.all([dataset('/data/hydrology/storage.json'), dataset('/data/sar/index.json'), dataset('/data/urban/index.json'), dataset('/data/sar/nisar-browse.json'), dataset('/data/hydrology/weather.json')]);
  const query = new URLSearchParams(window.location.search);
  if (state.reservoirs.some(row => row.id === query.get('area'))) state.selected = query.get('area');
  const requested = radarAt(catalog().rows, state.selected, query.get('date'));
  configureTimeline(requested?.date);
  if (requested) {
    const before = radarAt(catalog().rows, state.selected, query.get('compare'));
    restoreComparison({beforeDate:before?.date, compare:Boolean(before), divider:query.get('divider')});
    // In the observatory the original scan has its own preview below the mask map.
    $('radar-details').open = $('layer-radar').checked = query.get('view') === 'radar';
  }
  bind();
  try { state.map = createAquaMap($('aqua-map'), { reservoirs: state.reservoirs, onSelect: id => chooseReservoir(id, false), onLayerStatus: value => state.experience?.setUrbanStatus(value), onError: message => { $('map-error').textContent = message; $('map-error').hidden = false; } }); }
  catch (error) { $('map-error').textContent = error.message; $('map-error').hidden = false; }
  state.chart = createStorageChart($('storage-chart'), { observations: [...state.storage.observations, ...combinedStorage(state.storage.observations)], sources: state.storage.sources, reservoirs: state.reservoirs, onSelectDate: selectDataDate });
  state.multi = createMultivariableChart($('multivariable-chart'), { storage:state.storage, weather:state.weather, urban:state.urban, reservoirs:state.reservoirs, selectedDate:state.date, onSelectDate:selectDataDate });
  try {
    const response = await fetch('/data/forecast/index.json'); if (!response.ok) throw Error('No se pudo cargar la evidencia del pronóstico.');
    const forecastData = await response.json();
    const officialContext = await fetch('/data/forecast/official-context.json').then(result => result.ok ? result.json() : {}).catch(() => ({}));
    state.forecast = createForecast($('forecast-module'), { storage:state.storage, weather:state.weather, forecastData, officialContext, selectedDate:queryDate(), onChange:value=>state.advisory?.update(value) });
  } catch(error) { $('forecast-module').innerHTML = `<p class="empty-message">${e(error.message)} No se generan resultados de reemplazo.</p>`; }
  state.advisory = createAdvisory($('advisory-module'), { forecastState:state.forecast?.getState() ?? {}, storage:state.storage, reservoirs:state.reservoirs });
  state.map?.setDivider(Number($('compare-divider').value));
  if (requested || state.selected !== 'la-boca') {
    state.multi?.setReservoir(state.selected);
    state.forecast?.setReservoir(state.selected);
    state.map?.select(state.selected);
  }
  renderSources(); render(); state.map?.focus(state.selected);
  const radarDays = new Set(state.sar.observations.map(o => o.date.slice(0, 10))).size;
  $('app-status').textContent = `${state.storage.observations.length} registros oficiales · ${state.sar.observations.length} observaciones Sentinel-1 en ${radarDays} fechas · ${state.urban.observations.filter(o => o.variable === 'built_up_area').length} épocas GHSL · ${state.nisar.layers.length} vistas NISAR. Cobertura parcial; áreas SAR experimentales. NISAR RGB no produce métricas de agua.`;
  $('app-status').dataset.fullStatus = $('app-status').textContent;
  if (!state.storage.observations.length) $('app-status').classList.add('error');
  state.experience?.render();
}
start().catch(error => { $('app-status').textContent = `No se pudo iniciar el explorador: ${error.message} La demo original sigue disponible en “Catálogo NISAR”.`; $('app-status').classList.add('error'); });
