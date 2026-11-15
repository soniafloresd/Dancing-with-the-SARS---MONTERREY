import { combinedStorage, latestAt, latestLayerAt, labelDate, number, timestamp, timelineDates, qualityLabel, safeUrl, escapeHtml as e } from './aqua-data.mjs';
import { createAquaMap } from './aqua-map.mjs';
import { createStorageChart } from './aqua-chart.mjs';

const $ = id => document.getElementById(id);
const empty = () => ({ status: 'unavailable', sources: [], observations: [], layers: [], warnings: [] });
const state = { reservoirs: [], storage: empty(), sar: empty(), urban: empty(), nisar: empty(), selected: 'la-boca', dates: [], date: '',
  mode: 'radar', compare: false, beforeDate: '', timer: null, map: null, chart: null };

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
  state.dates = entries ? [...new Set(entries.map(o => state.mode === 'nisar' ? o.date.slice(0, 10) : o.date))].sort((a, b) => timestamp(a) - timestamp(b)) : timelineDates(state.sar, state.storage, state.urban, state.nisar);
  if (!state.dates.length && state.mode !== 'all') { state.mode = 'all'; $('timeline-mode').value = 'all'; configureTimeline(preferred); return; }
  state.date = state.dates.includes(preferred) ? preferred : state.dates.find(date => date.startsWith('2022-07-20')) ?? state.dates.at(-1) ?? '';
  $('master-timeline').max = String(Math.max(0, state.dates.length - 1));
  $('master-timeline').disabled = state.dates.length < 2;
  $('play-button').disabled = state.dates.length < 2;
  $('timeline-start').textContent = labelDate(state.dates[0]); $('timeline-end').textContent = labelDate(state.dates.at(-1));
  const radarDates = [...new Set(state.sar.observations.map(o => o.date))].sort((a, b) => timestamp(a) - timestamp(b));
  $('before-date').innerHTML = radarDates.map(date => `<option value="${e(date)}">${e(labelDate(date))} · UTC</option>`).join('');
  state.beforeDate = radarDates.includes(state.beforeDate) ? state.beforeDate : radarDates[0] ?? '';
  $('before-date').value = state.beforeDate;
  $('compare-button').disabled = radarDates.length < 2;
}
function chooseDate(date) {
  stop();
  if (!state.dates.includes(date)) { state.mode = 'all'; $('timeline-mode').value = 'all'; configureTimeline(date); }
  else state.date = date;
  render();
}
function chooseReservoir(id, focus = true) {
  state.selected = id; state.map?.select(id); if (focus) state.map?.focus(id); render();
}
function renderCards() {
  const focusedArea = $('reservoir-cards').contains(document.activeElement) ? document.activeElement.dataset.area : null;
  $('reservoir-cards').innerHTML = state.reservoirs.map(reservoir => {
    const observation = latestAt(state.storage.observations, reservoir.id, 'storage', state.date);
    const dateLabel = observation ? `${labelDate(observation.date)}${observation.granularity === 'month' ? ' · día no especificado' : ''}${observation.quality === 'estimated' ? ' · estimación' : ''}` : null;
    return `<button class="reservoir-card" data-area="${e(reservoir.id)}" aria-pressed="${reservoir.id === state.selected}" aria-label="Explorar ${e(reservoir.name)}"><h3>${e(reservoir.name)}</h3><span class="card-volume">${number(observation?.value)} <small>hm³</small></span><span class="place">${e(reservoir.region)}</span><span class="card-date">${observation ? `Registro: ${e(dateLabel)}` : 'Sin registro anterior a esta fecha'}</span></button>`;
  }).join('');
  for (const button of $('reservoir-cards').querySelectorAll('button')) {
    button.addEventListener('click', () => chooseReservoir(button.dataset.area));
    if (button.dataset.area === focusedArea) button.focus({ preventScroll: true });
  }
}
function renderSelected() {
  const reservoir = state.reservoirs.find(r => r.id === state.selected); if (!reservoir) return;
  const observation = latestAt(state.sar.observations, reservoir.id, 'surface_water_area', state.date);
  const source = state.sar.sources.find(s => s.id === observation?.sourceId);
  $('selected-name').textContent = reservoir.name; $('selected-region').textContent = reservoir.region;
  $('surface-title').textContent = 'Cuerpo principal de agua candidata';
  $('map-label').textContent = state.mode === 'urban' ? 'MONTERREY · RECTÁNGULO DE ESTUDIO GHSL' : `${reservoir.name.toUpperCase()} · NUEVO LEÓN`;
  $('surface-value').innerHTML = `${number(observation?.value, 2)} <small>km²</small>`;
  $('surface-date').textContent = observation ? `Adquisición: ${labelDate(observation.date)} · UTC` : 'Sin adquisición anterior a la fecha seleccionada';
  $('surface-quality').textContent = observation ? qualityLabel(observation.quality) : 'Sin observación';
  let sourceMarkup = observation ? `<p>${sourceLink(source)}</p><p>${e(source?.sensor)} · ${e(source?.provider)}</p><p>Resolución nativa: ${e(Array.isArray(source?.resolutionMeters) ? source.resolutionMeters.join(' × ') : source?.resolutionMeters ?? 'No documentada')} m. Espaciado de píxel: ${e(source?.pixelSpacingMeters ?? '—')} m.</p><p>${e(qualityLabel(observation.quality))}. Cobertura válida: ${number(observation.coverageFraction * 100)}%.</p>` : '<p>No hay una adquisición de radar disponible para este momento.</p>';
  if (observation?.quality === 'failed_quality') sourceMarkup += '<p>El clasificador no separa agua con suficiente confianza. Se conserva el radar original; la máscara y su área no se muestran como agua.</p>';
  else if (observation) sourceMarkup += '<p>Agua candidata: puede incluir suelo oscuro, sombras y otros falsos positivos. Sin validación independiente; no usar como medida oficial.</p>';
  if (safeUrl(observation?.assets?.metadata)) sourceMarkup += `<p><a href="${e(observation.assets.metadata)}" target="_blank" rel="noopener noreferrer">Parámetros y procedencia ↗</a></p>`;
  $('layer-source').innerHTML = sourceMarkup;
  const built = latestAt(state.urban.observations, 'monterrey', 'built_up_area', state.date);
  $('urban-note').textContent = built ? `GHSL · época ${built.date}: ${number(built.value)} km² construidos estimados. Rectángulo de estudio, no límite metropolitano. No mide industria.` : 'Sin época GHSL anterior a esta fecha. No se dibuja una expansión inventada.';
  const context = state.urban.layers.find(layer => layer.id === `satellite-${state.mode === 'urban' ? 'monterrey' : state.selected}`);
  const baseText = $('basemap').value === 'satellite' ? 'NASA MODIS · 4 nov 2026 · rejilla 250 m' : $('basemap').value === 'streets' ? 'OpenStreetMap · cartografía en línea' : 'Capas locales';
  $('context-caption').textContent = `${baseText}${context && $('layer-satellite').checked ? ` / Sentinel-2 · ${labelDate(context.date)}` : ''} · fondo de contexto fijo, no histórico`;
  if (state.mode === 'nisar') renderNisar(reservoir);
}
function renderNisar(reservoir) {
  const layer = latestLayerAt(state.nisar.layers, reservoir.id, state.date);
  const source = state.nisar.sources.find(item => item.id === layer?.sourceId);
  $('surface-title').textContent = 'NISAR · vista previa oficial';
  $('surface-value').innerHTML = layer ? 'GCOV <small>RGB</small>' : '—';
  $('surface-date').textContent = layer ? `Fecha efectiva: ${labelDate(layer.date)} · UTC` : 'Sin vista NISAR anterior a esta fecha';
  $('surface-quality').textContent = 'Visualización · sin área derivada';
  $('layer-source').innerHTML = layer ? `<p>${sourceLink(source)}</p><p>${e(source?.sensor ?? 'NISAR L-band SAR')} · ${e(source?.provider ?? 'NASA GIBS / ASF')}</p><p>Producto de origen: ${e(source?.maturity ?? 'Consultar fuente')}. La visualización RGB no es una medición de retrodispersión ni una máscara de agua.</p><p>Rejilla de visualización GIBS: ${number(source?.visualizationPixelSpacingMeters, 3)} m. La resolución nativa no se infiere de esta imagen. El PNG exportado puede tener un espaciado distinto.</p><p>${e(source?.method ?? '')}</p><p>El color azul también puede corresponder a suelo o arena. No estimamos área a partir de los colores.</p>${safeUrl(layer.metadata) ? `<p><a href="${e(layer.metadata)}" target="_blank" rel="noopener noreferrer">Fecha efectiva y procedencia ↗</a></p>` : ''}` : '<p>Esta presa no tiene una vista previa anterior a la fecha seleccionada. No se sustituye con imágenes de otra fecha sin indicarlo.</p>';
  if (layer) $('context-caption').textContent = `NISAR GCOV · ${labelDate(layer.date)} · vista RGB, sin medición de agua / ${$('context-caption').textContent}`;
}
function render() {
  const isNisar = state.mode === 'nisar';
  $('layer-water').disabled = isNisar; $('layer-radar').disabled = isNisar;
  $('layer-nisar').disabled = !isNisar;
  if (!isNisar) $('layer-nisar').checked = false;
  renderCards(); renderSelected();
  $('timeline-date').textContent = labelDate(state.date);
  $('master-timeline').value = String(Math.max(0, state.dates.indexOf(state.date)));
  $('master-timeline').setAttribute('aria-valuetext', labelDate(state.date));
  const precisionNote = state.mode === 'radar' ? 'Fechas reales de adquisición · UTC. Sin interpolación entre imágenes.' : isNisar ? 'Vistas RGB oficiales con fecha efectiva comprobada. Se conserva la última vista anterior por presa; no se deriva área de agua.' : state.mode === 'urban' ? 'Épocas nominales GHSL. Superficie construida estimada; no observaciones diarias.' : 'Fechas y periodos publicados. Cada indicador conserva la fecha de su último registro anterior.';
  $('timeline-note').textContent = precisionNote;
  const after = latestAt(state.sar.observations, state.selected, 'surface_water_area', state.date);
  const priorDates = [...new Set(state.sar.observations.filter(o => o.areaId === state.selected && timestamp(o.date) < timestamp(after?.date ?? '')).map(o => o.date))].sort((a, b) => timestamp(a) - timestamp(b));
  $('compare-button').disabled = !priorDates.length || isNisar;
  if (!priorDates.length || isNisar) state.compare = false;
  if (!priorDates.includes(state.beforeDate)) state.beforeDate = priorDates[0] ?? '';
  $('before-date').innerHTML = priorDates.map(date => `<option value="${e(date)}">${e(labelDate(date))} · UTC</option>`).join('');
  $('before-date').value = state.beforeDate;
  $('compare-button').setAttribute('aria-pressed', String(state.compare));
  for (const id of ['compare-controls', 'compare-caption', 'compare-slider-wrap']) $(id).hidden = !state.compare;
  $('before-label').textContent = `ANTES · ${labelDate(state.beforeDate)}`;
  $('after-label').textContent = `DESPUÉS · ${labelDate(after?.date)}`;
  state.map?.update({ sar: state.sar, urban: state.urban, nisar: state.nisar, date: state.date, beforeDate: state.beforeDate, compare: state.compare,
    layers: { water: !isNisar && $('layer-water').checked, radar: !isNisar && $('layer-radar').checked, nisar: isNisar && $('layer-nisar').checked, urban: $('layer-urban').checked, satellite: $('layer-satellite').checked } });
  state.chart?.setDate(state.date);
}
function renderSources() {
  const sources = [...state.storage.sources, ...state.sar.sources, ...state.urban.sources, ...state.nisar.sources];
  $('source-list').innerHTML = `<ul>${sources.map(source => `<li>${sourceLink(source)}<br>${e(source.provider)} · ${e(source.temporalResolution)}${source.sensor ? ` · ${e(source.sensor)}` : ''}${source.resolutionMeters ? ` · resolución nativa ${e(Array.isArray(source.resolutionMeters) ? source.resolutionMeters.join(' × ') : source.resolutionMeters)} m` : ''}${source.maturity ? ` · ${e(source.maturity)}` : ''}<br>${e(source.method ?? '')}</li>`).join('')}<li><a href="https://nasa-gibs.github.io/gibs-api-docs/access-basics/" target="_blank" rel="noopener noreferrer">NASA GIBS · fondo MODIS Terra de contexto ↗</a><br>4 noviembre 2026 · rejilla de visualización 250 m · color verdadero corregido, producto v6.1 STD. Fondo fijo; no se utiliza para clasificar agua.</li></ul>`;
  $('data-limitations').textContent = state.storage.warnings.join(' ');
  const urban = state.urban.observations.filter(o => o.variable === 'built_up_area').sort((a, b) => timestamp(a) - timestamp(b));
  if (urban.length >= 2) $('urban-story').textContent = `GHSL estima ${number(urban[0].value)} km² construidos en ${urban[0].date} y ${number(urban.at(-1).value)} km² en ${urban.at(-1).date}, dentro del mismo rectángulo de estudio. No equivale a superficie industrial ni demuestra causalidad.`;
}
function bind() {
  $('fit-region').addEventListener('click', () => state.map?.fitRegion());
  $('focus-selected').addEventListener('click', () => state.map?.focus());
  $('master-timeline').addEventListener('input', event => { stop(); state.date = state.dates[Number(event.target.value)]; render(); });
  $('timeline-mode').addEventListener('change', event => {
    stop(); state.mode = event.target.value; $('layer-nisar').checked = state.mode === 'nisar';
    if (state.mode === 'urban') { $('layer-urban').checked = true; state.map?.focus('monterrey'); }
    configureTimeline(); render();
  });
  $('play-button').addEventListener('click', play);
  $('play-speed').addEventListener('change', () => { if (state.timer) { stop(); play(); } });
  $('compare-button').addEventListener('click', () => { stop(); state.compare = !state.compare; render(); });
  $('before-date').addEventListener('change', event => { state.beforeDate = event.target.value; render(); });
  $('compare-divider').addEventListener('input', event => state.map?.setDivider(Number(event.target.value)));
  for (const id of ['layer-water', 'layer-radar', 'layer-nisar', 'layer-urban', 'layer-satellite']) $(id).addEventListener('change', render);
  $('basemap').addEventListener('change', event => { $('map-error').hidden = true; state.map?.setBase(event.target.value); renderSelected(); });
  $('story-crisis').addEventListener('click', () => {
    stop(); state.mode = 'radar'; $('timeline-mode').value = 'radar'; configureTimeline();
    state.date = state.dates.find(date => date.startsWith('2022-07-20')) ?? state.dates[0]; state.chart?.setRange?.('2022'); render(); $('explorar').scrollIntoView();
  });
  $('story-alberto').addEventListener('click', () => { chooseDate('2024-06-25'); state.chart?.setRange?.('alberto'); $('storage-chart').scrollIntoView(); });
  $('story-urban').addEventListener('click', () => { stop(); state.mode = 'urban'; $('timeline-mode').value = 'urban'; configureTimeline(); state.compare = false; $('layer-urban').checked = true; state.map?.focus('monterrey'); render(); $('explorar').scrollIntoView(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
}
async function start() {
  const reservoirsResponse = await fetch('/api/reservoirs'); if (!reservoirsResponse.ok) throw new Error('No se pudieron cargar las presas.');
  state.reservoirs = await reservoirsResponse.json();
  [state.storage, state.sar, state.urban, state.nisar] = await Promise.all([dataset('/data/hydrology/storage.json'), dataset('/data/sar/index.json'), dataset('/data/urban/index.json'), dataset('/data/sar/nisar-browse.json')]);
  $('timeline-mode').querySelector('option[value="nisar"]').disabled = !state.nisar.layers.length;
  configureTimeline(); bind();
  try { state.map = createAquaMap($('aqua-map'), { reservoirs: state.reservoirs, onSelect: id => chooseReservoir(id, false), onError: message => { $('map-error').textContent = message; $('map-error').hidden = false; } }); }
  catch (error) { $('map-error').textContent = error.message; $('map-error').hidden = false; }
  state.chart = createStorageChart($('storage-chart'), { observations: [...state.storage.observations, ...combinedStorage(state.storage.observations)], sources: state.storage.sources, reservoirs: state.reservoirs, onSelectDate: chooseDate });
  renderSources(); render();
  const radarDates = new Set(state.sar.observations.map(o => o.date)).size;
  $('app-status').textContent = `${state.storage.observations.length} registros oficiales · ${radarDates} adquisiciones Sentinel-1 · ${state.urban.observations.filter(o => o.variable === 'built_up_area').length} épocas GHSL · ${state.nisar.layers.length} vistas NISAR. Cobertura parcial; áreas SAR experimentales. NISAR RGB no produce métricas de agua.`;
  if (!state.storage.observations.length) $('app-status').classList.add('error');
}
start().catch(error => { $('app-status').textContent = `No se pudo iniciar el explorador: ${error.message} La demo original sigue disponible en “Catálogo NISAR”.`; $('app-status').classList.add('error'); });
