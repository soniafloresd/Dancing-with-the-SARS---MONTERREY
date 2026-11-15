'use strict';

const $ = (id) => document.getElementById(id);
const labels = { validated: 'Validado', provisional: 'Provisional', beta: 'Beta' };
const descriptions = { validated: 'Productos publicados en la colección validada de NISAR.', provisional: 'Productos provisionales: revisa las limitaciones antes de comparar.', beta: 'Productos beta: resultados preliminares de calibración y procesamiento.', all: 'Madureces separadas por etiqueta. No equivalen a una serie homogénea.' };
const state = { reservoirs: [], catalog: null, visible: [], selectedId: null, request: 0, loading: false };
let map, footprintLayer, areaLayer, referenceLayer;
const dateFormatter = new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDateFormatter = new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const formatDate = (date) => date && Number.isFinite(Date.parse(date)) ? dateFormatter.format(new Date(date)).replaceAll('.', '') : 'Sin fecha';
const formatShortDate = (date) => date && Number.isFinite(Date.parse(date)) ? shortDateFormatter.format(new Date(date)).replaceAll('.', '') : 'Sin fecha';
const node = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el; };
function safeURL(value) { try { const url = new URL(value); return url.protocol === 'https:' ? url.href : null; } catch { return null; } }
function link(text, href, className) { const el = node('a', className, text); const url = safeURL(href); if (url) { el.href = url; el.target = '_blank'; el.rel = 'noopener noreferrer'; } return el; }

function initializeMap() {
  if (!window.L) { $('map-offline').hidden = false; $('map-offline').textContent = 'No se pudo cargar el visor de mapas. La tabla conserva toda la evidencia.'; return; }
  map = L.map('map', { scrollWheelZoom: false, zoomControl: true }).setView([25.1, -99.7], 8);
  let tileErrors = 0;
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  tiles.on('tileerror', () => { tileErrors++; if (tileErrors >= 3) $('map-offline').hidden = false; });
  tiles.on('tileload', () => { tileErrors = 0; $('map-offline').hidden = true; });
  footprintLayer = L.featureGroup().addTo(map);
  areaLayer = L.featureGroup().addTo(map);
  referenceLayer = L.featureGroup().addTo(map);
  new ResizeObserver(() => map.invalidateSize()).observe($('map'));
}

function renderReservoir() {
  const reservoir = state.reservoirs.find((item) => item.id === $('reservoir-select').value);
  if (!reservoir) return;
  $('reservoir-title').textContent = reservoir.name;
  $('reservoir-region').textContent = reservoir.region;
  $('coordinate-value').textContent = `${reservoir.point[1].toFixed(5)}° N · ${Math.abs(reservoir.point[0]).toFixed(5)}° O`;
  const source = safeURL(reservoir.coordinateSource);
  $('coordinate-source').textContent = `${reservoir.pointLabel || 'Punto de referencia del embalse'} ↗`;
  if (source) $('coordinate-source').href = source; else $('coordinate-source').removeAttribute('href');
  if (!map) return;
  areaLayer.clearLayers(); referenceLayer.clearLayers(); footprintLayer.clearLayers();
  const [west, south, east, north] = reservoir.bbox;
  L.rectangle([[south, west], [north, east]], { color: '#234f61', weight: 1.5, dashArray: '6 5', fillOpacity: 0.025 }).addTo(areaLayer);
  const marker = L.circleMarker([reservoir.point[1], reservoir.point[0]], { radius: 6, color: '#fff', weight: 2, fillColor: '#173d46', fillOpacity: 1 }).addTo(referenceLayer);
  marker.bindTooltip(node('span', '', `${reservoir.name} · referencia`), { permanent: true, direction: 'top', offset: [0, -8], className: 'reference-tooltip' });
  recenter();
}

function recenter() {
  if (!map || !areaLayer.getLayers().length) return;
  map.fitBounds(areaLayer.getBounds(), { padding: [24, 24], maxZoom: 12, animate: false });
}

function setLoading(loading) {
  state.loading = loading;
  $('refresh-button').disabled = loading || !$('reservoir-select').value;
  $('refresh-button').lastChild.textContent = loading ? ' Consultando…' : ' Actualizar catálogo';
  $('export-button').disabled = loading || !state.catalog;
  $('observaciones').setAttribute('aria-busy', String(loading));
}

function notify(message, level = '') { $('notification').className = `notification ${level}`; $('notification').textContent = message; }

async function loadCatalog(refresh = false) {
  const requestId = ++state.request;
  const reservoirId = $('reservoir-select').value;
  const changedReservoir = state.catalog?.reservoir.id !== reservoirId;
  if (changedReservoir) { state.catalog = null; state.selectedId = null; $('snapshot-time').textContent = 'Consulta pendiente'; renderResults(); }
  setLoading(true);
  notify(refresh ? 'Consultando NASA CMR… conservamos la evidencia anterior hasta recibir una respuesta.' : 'Cargando la última evidencia guardada…');
  try {
    const response = await fetch(`/api/catalog?reservoir=${encodeURIComponent(reservoirId)}${refresh ? '&refresh=1' : ''}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'El catálogo no está disponible.');
    if (requestId !== state.request) return;
    if (!Array.isArray(data.collections)) throw new Error('La respuesta del catálogo no tiene el formato esperado.');
    state.catalog = data;
    const errors = data.collections.filter((collection) => collection.error || !collection.complete);
    const sourceLabel = data.source === 'live' ? 'Consulta en vivo completada' : 'Evidencia guardada';
    const note = errors.length ? ' Algunas colecciones están incompletas o no pudieron consultarse; revisa sus enlaces originales.' : '';
    notify(`${sourceLabel} · ${formatDate(data.generatedAt)}. ${data.warning || 'Los resultados representan metadatos de catálogo.'}${note}`, data.warning || errors.length ? 'warning' : '');
    $('snapshot-time').textContent = `Evidencia: ${new Date(data.generatedAt).toISOString().replace('T', ' ').slice(0, 19)} UTC`;
    renderResults();
  } catch (error) {
    if (requestId !== state.request) return;
    notify(`No se pudo completar la consulta: ${error.message}${state.catalog ? ' Se conserva la evidencia anterior.' : ' Pulsa Actualizar catálogo para volver a intentarlo.'}`, 'error');
    if (!state.catalog) $('snapshot-time').textContent = 'Sin evidencia cargada';
    renderResults();
  } finally { if (requestId === state.request) setLoading(false); }
}

function filterProducts() {
  if (!state.catalog) return [];
  const maturity = $('maturity-select').value, start = $('start-date').value, end = $('end-date').value;
  if (start && end && start > end) return [];
  return state.catalog.collections.filter((collection) => maturity === 'all' || collection.maturity === maturity)
    .flatMap((collection) => collection.granules.map((granule) => ({ ...granule, maturity: collection.maturity, collectionId: collection.id, queryUrl: collection.queryUrl })))
    .filter((item) => (!$('point-only').checked || item.coversReferencePoint === true) && (!start || item.start?.slice(0, 10) >= start) && (!end || item.start?.slice(0, 10) <= end))
    .sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')) || a.id.localeCompare(b.id));
}

function renderResults() {
  state.visible = filterProducts();
  if (!state.visible.some((item) => item.id === state.selectedId)) state.selectedId = state.visible[0]?.id || null;
  const dates = [...new Set(state.visible.map((item) => item.start?.slice(0, 10)).filter(Boolean))];
  const haveData = Boolean(state.catalog);
  $('product-count').textContent = haveData ? state.visible.length : '—';
  $('date-count').textContent = haveData ? dates.length : '—';
  $('latest-date').textContent = dates.length ? formatShortDate(dates[0]) + ' ' + dates[0].slice(0, 4) : '—';
  $('coverage-note').textContent = $('point-only').checked ? 'Sobre el punto de referencia' : 'Intersección con zona de búsqueda';
  const selectedCollections = state.catalog?.collections.filter((c) => $('maturity-select').value === 'all' || c.maturity === $('maturity-select').value) || [];
  const incomplete = selectedCollections.some((c) => c.error || !c.complete);
  $('product-note').textContent = incomplete ? 'Resultado parcial · revisar consulta' : 'Con los filtros actuales';
  $('results-count').textContent = haveData ? `${state.visible.length} productos · ${dates.length} fechas${incomplete ? ' · parcial' : ''}` : 'Sin evidencia cargada';
  $('empty-state').hidden = Boolean(state.visible.length);
  $('empty-state').querySelector('h3').textContent = haveData ? (incomplete ? 'No hay coincidencias en la evidencia parcial' : 'Sin coincidencias con estos filtros') : 'Aún no hay evidencia cargada';
  $('empty-state').querySelector('p').textContent = haveData ? 'Prueba otra madurez o amplía las fechas. Una consulta fallida no significa que no existan datos.' : 'Carga o actualiza el catálogo para consultar observaciones verificables.';
  const invalidDates = $('start-date').value && $('end-date').value && $('start-date').value > $('end-date').value;
  $('end-date').setCustomValidity(invalidDates ? 'La fecha final debe ser posterior a la inicial.' : '');
  if (invalidDates) {
    $('empty-state').querySelector('h3').textContent = 'Revisa el intervalo de fechas';
    $('empty-state').querySelector('p').textContent = 'La fecha «Hasta» debe ser igual o posterior a «Desde». Corrige las fechas o restablece los filtros.';
    $('results-count').textContent = 'Intervalo de fechas inválido';
  }
  renderTable(); renderTimeline(); renderDetail();
}

function renderTable() {
  const body = $('observations-body'); body.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const item of state.visible) {
    const row = node('tr', item.id === state.selectedId ? 'selected' : '');
    const dateCell = node('td');
    const button = node('button', 'observation-button', formatDate(item.start));
    button.type = 'button'; button.dataset.productId = item.id; button.setAttribute('aria-label', `Ver producto ${item.id}, ${formatDate(item.start)}`);
    button.setAttribute('aria-pressed', String(item.id === state.selectedId));
    button.append(node('span', 'observation-time', item.start?.slice(11, 19) || 'Hora desconocida'));
    button.addEventListener('click', () => selectProduct(item.id)); dateCell.append(button); row.append(dateCell);
    const maturityCell = node('td'); maturityCell.append(node('span', `maturity-badge ${item.maturity}`, labels[item.maturity] || item.maturity)); row.append(maturityCell);
    row.append(node('td', 'coverage-text', item.coversReferencePoint === true ? 'Cubre punto' : item.coversReferencePoint === false ? 'Sólo zona' : 'Sin huella'));
    row.append(node('td', 'table-id', item.id)); fragment.append(row);
  }
  body.append(fragment);
}

function renderTimeline() {
  const timeline = $('timeline'); timeline.replaceChildren();
  const grouped = new Map();
  for (const product of state.visible) { const date = product.start?.slice(0, 10) || ''; if (!grouped.has(date)) grouped.set(date, []); grouped.get(date).push(product); }
  if (!grouped.size) { timeline.append(node('p', 'timeline-empty', 'La cronología mostrará las fechas que coincidan con tus filtros.')); return; }
  for (const [date, items] of [...grouped].sort(([a], [b]) => a.localeCompare(b))) {
    const active = items.some((item) => item.id === state.selectedId);
    const button = node('button', `timeline-day${active ? ' active' : ''}`, formatShortDate(date));
    button.type = 'button'; button.dataset.date = date; button.setAttribute('aria-label', `${formatDate(date)}, ${items.length} productos`); button.setAttribute('aria-pressed', String(active));
    button.append(node('span', '', `${date.slice(0, 4)} · ${items.length} ${items.length === 1 ? 'producto' : 'productos'}`));
    button.addEventListener('click', () => selectProduct(items[0].id)); timeline.append(button);
  }
}

function property(label, value, monospace = false) {
  const list = node('dl', 'detail-property'); list.append(node('dt', '', label), node('dd', monospace ? 'monospace' : '', value)); return list;
}

function renderDetail() {
  const item = state.visible.find((product) => product.id === state.selectedId);
  const content = $('detail-content'); content.replaceChildren();
  if (footprintLayer) footprintLayer.clearLayers();
  if (!item) { $('detail-date').textContent = 'Selecciona una observación'; content.append(node('p', 'muted', 'Consulta su identificador, huella y fuente original.')); return; }
  $('detail-date').textContent = formatDate(item.start);
  content.append(node('span', `maturity-badge ${item.maturity}`, labels[item.maturity] || item.maturity));
  content.append(property('Cobertura publicada', item.coversReferencePoint === true ? 'Cubre punto de referencia. Píxeles aún no validados.' : item.coversReferencePoint === false ? 'Sólo intersecta zona de búsqueda.' : 'Huella no disponible.'));
  content.append(property('ID de catálogo', item.id, true));
  content.append(property('Producto', item.title, true));
  if (Number.isFinite(item.sizeMB) && item.sizeMB > 0) content.append(property('Tamaño publicado', `${item.sizeMB.toFixed(1)} MB según catálogo`));
  content.append(link('Consultar metadatos originales ↗', `https://cmr.earthdata.nasa.gov/search/concepts/${encodeURIComponent(item.id)}.umm_json`, 'detail-link'));
  content.append(link('Reproducir consulta CMR ↗', item.queryUrl, 'detail-more-link'));
  const download = item.links?.find((entry) => safeURL(entry.href) && (entry.rel?.includes('data#') || /\.h5(?:\?|$)/i.test(entry.href)));
  if (download) content.append(link('Archivo de datos · Earthdata ↗', download.href, 'detail-more-link'));
  if (map && item.geometry) {
    try {
      const footprint = L.geoJSON(item.geometry, { style: { color: '#176d60', weight: 2, fillColor: '#38a37d', fillOpacity: 0.09 } }).addTo(footprintLayer);
      footprint.bindTooltip(node('span', '', `Huella SAR · ${formatDate(item.start)}`));
      const showFootprint = node('button', 'small-button footprint-button', 'Ver huella completa en el mapa');
      showFootprint.type = 'button';
      showFootprint.addEventListener('click', () => {
        map.fitBounds(footprint.getBounds(), { padding: [24, 24], animate: false });
        $('explorador').scrollIntoView({ behavior: 'instant', block: 'start' });
      });
      content.append(showFootprint);
    } catch { content.append(node('p', 'field-note', 'La geometría publicada no pudo dibujarse.')); }
  }
}

function selectProduct(id) {
  const focused = document.activeElement;
  const focusedProduct = focused?.dataset.productId, focusedDate = focused?.dataset.date;
  state.selectedId = id; renderTable(); renderTimeline(); renderDetail();
  const replacement = [...document.querySelectorAll(focusedProduct ? '.observation-button' : '.timeline-day')]
    .find((button) => focusedProduct ? button.dataset.productId === focusedProduct : focusedDate && button.dataset.date === focusedDate);
  replacement?.focus({ preventScroll: true });
}

function exportEvidence() {
  if (!state.catalog) return;
  const payload = { exportedAt: new Date().toISOString(), interpretation: 'Metadatos de disponibilidad SAR. No representa una medición de agua ni verificación de píxeles.', filters: { maturity: $('maturity-select').value, start: $('start-date').value || null, end: $('end-date').value || null, pointOnly: $('point-only').checked }, visibleProductIds: state.visible.map((item) => item.id), catalog: state.catalog };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  const anchor = node('a'); anchor.href = url; anchor.download = `waterpulse-${state.catalog.reservoir.id}-${new Date().toISOString().slice(0, 10)}.json`; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindEvents() {
  $('reservoir-select').addEventListener('change', () => { renderReservoir(); loadCatalog(); });
  $('refresh-button').addEventListener('click', () => loadCatalog(true));
  $('export-button').addEventListener('click', exportEvidence);
  $('recenter-button').addEventListener('click', recenter);
  for (const id of ['maturity-select', 'start-date', 'end-date', 'point-only']) $(id).addEventListener('change', () => { $('maturity-description').textContent = descriptions[$('maturity-select').value]; renderResults(); });
  $('reset-filters').addEventListener('click', () => { $('maturity-select').value = 'validated'; $('start-date').value = ''; $('end-date').value = ''; $('point-only').checked = true; $('maturity-description').textContent = descriptions.validated; renderResults(); });
  for (const button of document.querySelectorAll('.help-button')) button.addEventListener('click', () => $('method-dialog').showModal());
  $('close-method').addEventListener('click', () => $('method-dialog').close());
}

async function initialize() {
  initializeMap(); bindEvents();
  try {
    const response = await fetch('/api/reservoirs');
    if (!response.ok) throw new Error('No se pudo cargar la lista de presas.');
    state.reservoirs = await response.json();
    if (!Array.isArray(state.reservoirs) || !state.reservoirs.length) throw new Error('No hay presas configuradas.');
    $('reservoir-select').replaceChildren(...state.reservoirs.map((reservoir) => { const option = node('option', '', reservoir.name); option.value = reservoir.id; return option; }));
    $('reservoir-select').disabled = false;
    renderReservoir(); await loadCatalog();
  } catch (error) { notify(`${error.message} Vuelve a cargar la página para reintentar.`, 'error'); renderResults(); }
}

initialize();
