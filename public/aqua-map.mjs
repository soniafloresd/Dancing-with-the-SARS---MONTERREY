import { escapeHtml, safeUrl } from './aqua-data.mjs';
import { radarAt, radarLayerAt } from './aqua-temporal.mjs';

const NASA_CONTEXT_DATE = '2026-11-04';
const isSatellite = layer => layer.role === 'satellite_context' || layer.id.startsWith('satellite-');
const isBuilt = layer => layer.role === 'built_up_surface' || layer.id.startsWith('ghsl-built-');
const URBAN_LOAD_TIMEOUT_MS = 12000;
const URBAN_MAX_ATTEMPTS = 3;
const validBounds = bounds => Array.isArray(bounds) && bounds.length === 2 && bounds.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)) &&
  bounds[0][0] >= -90 && bounds[1][0] <= 90 && bounds[0][1] >= -180 && bounds[1][1] <= 180 && bounds[0][0] < bounds[1][0] && bounds[0][1] < bounds[1][1];

export function createAquaMap(element, { reservoirs, onSelect, onError = () => {}, onLayerStatus = null }) {
  if (!window.L) throw new Error('No se pudo cargar Leaflet. Los registros oficiales siguen disponibles.');
  const L = window.L;
  const map = L.map(element, { zoomControl: false, scrollWheelZoom: false, minZoom: 6, maxZoom: 17, zoomSnap: .25, zoomDelta: .5, preferCanvas: false });
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
  map.attributionControl.addAttribution('Sentinel © Copernicus · GHSL © EU/JRC · NISAR NASA/JPL-Caltech, ASF');
  const panes = { optical: 210, beforeUrban: 349, urban: 350, nisar: 360, beforeRadar: 370, afterRadar: 371, beforeWater: 380, afterWater: 381 };
  for (const [name, zIndex] of Object.entries(panes)) {
    const pane = map.createPane(name); pane.style.zIndex = zIndex; pane.style.pointerEvents = 'none';
  }
  let generation = 0, selected = 'la-boca', comparison = false, divider = 50, base, tileErrors = 0;
  let comparisonMode = 'water';
  let opticalKey = '', urbanKey = '', nisarKey = '', sarKey = '';
  let destroyed = false, urbanGeneration = 0, urbanStatusKey = '';
  let urbanSelection = { enabled: false, date: null, beforeDate: null, compare: false, after: null, before: null };
  const urbanRecords = new Map();
  const groups = Object.fromEntries(Object.keys(panes).map(name => [name, L.layerGroup().addTo(map)]));
  const waterRenderers = { beforeWater: L.svg({ pane: 'beforeWater' }), afterWater: L.svg({ pane: 'afterWater' }) };
  const geometryCache = new Map();
  const focusBounds = new Map();
  const markers = new Map();
  const city = L.marker([25.6866, -100.3161], { interactive: false, icon: L.divIcon({ className: 'city-label', html: 'MONTERREY', iconSize: [110, 16] }) }).addTo(map);
  city.bindTooltip('Etiqueta de orientación de la ciudad; no representa un límite metropolitano.');
  for (const reservoir of reservoirs) {
    const marker = L.marker([reservoir.point[1], reservoir.point[0]], { keyboard: true,
      title: `${reservoir.name}, seleccionar presa`, icon: markerIcon(false) }).addTo(map);
    marker.bindTooltip(escapeHtml(reservoir.name), { permanent: true, direction: 'top', offset: [0, -12], className: 'reservoir-tooltip' });
    marker.on('click', () => onSelect(reservoir.id)); markers.set(reservoir.id, marker);
  }
  function markerIcon(active) { return L.divIcon({ className: 'reservoir-marker', html: `<span class="marker-dot${active ? ' selected' : ''}"></span>`, iconSize: [13, 13], iconAnchor: [6, 6] }); }
  function fitRegion() { map.fitBounds([[24.80, -100.60], [26.00, -99.15]], { padding: [45, 45], animate: false }); }
  function focus(areaId = selected) {
    if (areaId === 'monterrey') { map.fitBounds([[25.50, -100.60], [26.00, -100.00]], { padding: [20, 20], animate: false }); return; }
    const area = reservoirs.find(r => r.id === areaId); if (!area) return;
    const [w, s, e, n] = area.bbox;
    // These bounds adjust only the camera; the source geometry stays untouched.
    map.fitBounds(focusBounds.get(areaId) ?? [[s, w], [n, e]], { padding: [30, 30], animate: false });
  }
  function select(areaId) { selected = areaId; for (const [id, marker] of markers) marker.setIcon(markerIcon(id === selected)); }
  function setBase(name) {
    if (base) map.removeLayer(base); base = null; tileErrors = 0;
    if (name === 'local') return;
    base = name === 'streets'
      ? L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' })
      : L.tileLayer(`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${NASA_CONTEXT_DATE}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`, { maxNativeZoom: 9, maxZoom: 17, attribution: '<a href="https://earthdata.nasa.gov/gibs">NASA GIBS</a> · MODIS Terra · 4 nov 2026' });
    base.on('tileerror', () => { if (++tileErrors === 3) onError('El fondo en línea no responde. Las imágenes locales, el radar y los registros siguen disponibles. Selecciona “Solo capas locales”.'); });
    base.addTo(map);
  }
  function clip() {
    for (const name of ['beforeUrban', 'urban', 'beforeRadar', 'beforeWater', 'afterRadar', 'afterWater']) {
      const pane = map.getPane(name);
      const isUrbanPane = name === 'beforeUrban' || name === 'urban';
      if (!comparison || isUrbanPane !== (comparisonMode === 'urban')) { pane.style.clipPath = ''; continue; }
      const size = map.getSize();
      const left = name.startsWith('before') ? 0 : size.x * divider / 100;
      const right = name.startsWith('before') ? size.x * divider / 100 : size.x;
      const points = [[left, 0], [right, 0], [right, size.y], [left, size.y]].map(p => map.containerPointToLayerPoint(p));
      pane.style.clipPath = `polygon(${points.map(p => `${p.x}px ${p.y}px`).join(',')})`;
    }
  }
  async function geometry(url) {
    if (!geometryCache.has(url)) {
      const promise = fetch(url).then(response => { if (!response.ok) throw new Error(`No se pudo cargar ${url}`); return response.json(); });
      geometryCache.set(url, promise);
      promise.catch(() => geometryCache.delete(url));
    }
    return geometryCache.get(url);
  }
  function addImage(url, bounds, pane, opacity = 1) {
    if (!url || !bounds) return;
    const image = L.imageOverlay(url, bounds, { pane, opacity, interactive: false, crossOrigin: true });
    image.on('error', () => { image.setOpacity(0); onError('No se pudo cargar una imagen local. Recarga la página o consulta el registro de evidencia.'); });
    image.addTo(groups[pane]);
  }

  function currentUrban(record) {
    return !destroyed && record.generation === urbanGeneration && urbanRecords.get(record.pane) === record;
  }
  function reportUrban() {
    if (destroyed) return;
    const records = [...urbanRecords.values()];
    const dates = [urbanSelection.before?.date, urbanSelection.after?.date].filter(Boolean);
    const failed = records.find(record => record.status === 'error');
    let status, message;
    if (!urbanSelection.enabled) { status = 'disabled'; message = 'Superficie construida desactivada.'; }
    else if (!urbanSelection.after || (urbanSelection.compare && !urbanSelection.before)) {
      status = 'unavailable'; message = 'No hay una época GHSL disponible para una de las fechas solicitadas. No se sustituye por una imagen futura.';
    } else if (failed) {
      status = 'error'; message = `No se pudo cargar GHSL ${failed.asset.date}. ${failed.retryTimer ? 'Se reintentará automáticamente.' : 'Usa Reintentar capa para volver a cargarla.'}`;
    } else if (records.length && records.every(record => record.status === 'ready')) {
      status = 'ready'; message = `GHSL ${dates.join(' / ')} cargado. Superficie construida estimada; rectángulo fijo de estudio.`;
    } else {
      status = 'loading'; message = `Cargando GHSL ${dates.join(' / ')}…`;
    }
    const payload = { layer: 'urban', status, message, date: urbanSelection.after?.date ?? null,
      beforeDate: urbanSelection.before?.date ?? null, requestedDate: urbanSelection.date,
      requestedBeforeDate: urbanSelection.beforeDate, generation: urbanGeneration,
      attempt: Math.max(0, ...records.map(record => record.attempt)), automaticRetry: records.some(record => Boolean(record.retryTimer)),
      reason: failed?.reason ?? null };
    const key = JSON.stringify(payload);
    if (key !== urbanStatusKey) { urbanStatusKey = key; onLayerStatus?.(payload); }
  }
  function clearUrbanTimers(record) {
    clearTimeout(record.timeout); clearTimeout(record.retryTimer);
    record.timeout = null; record.retryTimer = null;
  }
  function removeUrbanImage(record) {
    if (record.image) {
      // Leaflet's internal remove listener unregisters map zoom/viewreset events.
      // Preserve it until removal finishes; off() beforehand leaks those events.
      groups[record.pane].removeLayer(record.image);
      record.image.off(); record.image = null;
    }
  }
  function failUrban(record, reason) {
    if (!currentUrban(record)) return;
    clearUrbanTimers(record);
    record.status = 'error'; record.reason = reason;
    record.image?.setOpacity(0);
    if (record.cycleAttempts < URBAN_MAX_ATTEMPTS && !reason.startsWith('invalid_')) {
      record.retryTimer = setTimeout(() => {
        record.retryTimer = null;
        if (currentUrban(record)) beginUrbanLoad(record);
      }, 650 * 2 ** (record.cycleAttempts - 1));
    }
    reportUrban();
    if (!record.retryTimer && !onLayerStatus) onError(`No se pudo cargar GHSL ${record.asset.date}. Reintenta la capa.`);
  }
  function beginUrbanLoad(record) {
    if (!currentUrban(record)) return;
    clearUrbanTimers(record); removeUrbanImage(record);
    record.attempt += 1; record.cycleAttempts += 1; record.status = 'loading'; record.reason = null;
    if (!validBounds(record.asset.bounds)) { failUrban(record, 'invalid_bounds'); return; }
    if (typeof record.asset.url !== 'string' || !safeUrl(record.asset.url)) { failUrban(record, 'invalid_url'); return; }
    const url = record.attempt === 1 ? record.asset.url : `${record.asset.url}${record.asset.url.includes('?') ? '&' : '?'}aqua_retry=${record.generation}-${record.attempt}-${Date.now()}`;
    const image = L.imageOverlay(url, record.asset.bounds, { pane: record.pane, opacity: 0, interactive: false, crossOrigin: true });
    record.image = image;
    const isCurrentImage = () => currentUrban(record) && record.image === image && record.status === 'loading';
    const loaded = () => {
      if (!isCurrentImage()) return;
      const element = image.getElement();
      if (!element?.naturalWidth || !element?.naturalHeight) { failUrban(record, 'empty_image'); return; }
      clearUrbanTimers(record); record.status = 'ready'; image.setOpacity(.65); clip(); reportUrban();
    };
    image.on('load', loaded);
    image.on('error', () => { if (isCurrentImage()) failUrban(record, 'image_error'); });
    record.timeout = setTimeout(() => { if (isCurrentImage()) failUrban(record, 'load_timeout'); }, URBAN_LOAD_TIMEOUT_MS);
    image.addTo(groups[record.pane]);
    // A cached image can already be decoded when the layer is attached.
    const element = image.getElement();
    if (element?.complete && element.naturalWidth > 0) queueMicrotask(loaded);
    reportUrban();
  }
  function syncUrban(selection) {
    urbanSelection = selection;
    const entries = [['beforeUrban', selection.before], ['urban', selection.after]].filter(([, asset]) => asset);
    const assetKey = asset => JSON.stringify([asset.id, asset.date, asset.url, asset.bounds]);
    const nextKey = JSON.stringify([entries.map(([pane, asset]) => [pane, assetKey(asset)]), selection.enabled, selection.compare]);
    if (nextKey === urbanKey) { reportUrban(); return; }
    urbanKey = nextKey; urbanGeneration += 1;
    for (const [pane, record] of urbanRecords) {
      const desired = entries.find(([name]) => name === pane)?.[1];
      if (!desired || record.key !== assetKey(desired)) {
        clearUrbanTimers(record); removeUrbanImage(record); urbanRecords.delete(pane);
      } else record.generation = urbanGeneration;
    }
    const created = [];
    for (const [pane, asset] of entries) if (!urbanRecords.has(pane)) {
      const record = { pane, asset, key: assetKey(asset), generation: urbanGeneration, attempt: 0, cycleAttempts: 0,
        status: 'loading', reason: null, timeout: null, retryTimer: null, image: null };
      urbanRecords.set(pane, record); created.push(record);
    }
    for (const record of created) beginUrbanLoad(record);
    reportUrban();
  }
  function retryLayer(layer) {
    if (destroyed || layer !== 'urban' || !urbanSelection.enabled) return false;
    const pending = [...urbanRecords.values()].filter(record => record.status !== 'ready');
    for (const record of pending) { record.cycleAttempts = 0; beginUrbanLoad(record); }
    return pending.length > 0;
  }
  async function renderSar(observation, side, options, ticket) {
    if (!observation) return;
    const assets = observation.assets ?? {};
    const hasMask=Number.isFinite(observation.value) && !['failed_quality','unavailable'].includes(observation.quality) && assets.maskGeojson;
    if (options.radar || (options.water && !hasMask)) addImage(assets.radarImage, assets.bounds, `${side}Radar`, .95);
    if (!options.water || !hasMask) return;
    const geojson = await geometry(assets.maskGeojson);
    if (ticket !== generation) return;
    const pane = `${side}Water`;
    L.geoJSON(geojson, { pane, renderer: waterRenderers[pane], interactive: false,
      style: { color: '#62e2f4', weight: 1.2, opacity: .9, fillColor: '#2fcce6', fillOpacity: .52 } }).addTo(groups[pane]);
  }
  async function update({ sar, urban, nisar = { layers: [] }, date, beforeDate, compare, comparisonKind = 'water', layers = {} }) {
    if (destroyed) return;
    comparison = compare;
    comparisonMode = comparisonKind === 'urban' ? 'urban' : 'water';
    const urbanComparison = compare && comparisonMode === 'urban';
    const waterComparison = compare && comparisonMode === 'water';
    for (const area of reservoirs) {
      const observation = radarAt(sar.observations, area.id, date);
      const satellite = urban.layers.find(layer => isSatellite(layer) && layer.areaId === area.id);
      const bounds = [observation?.assets?.bounds, satellite?.bounds].find(validBounds);
      if (bounds) focusBounds.set(area.id, bounds); else focusBounds.delete(area.id);
    }
    // The controller shows original radar in a separate evidence image. Legacy
    // callers may explicitly opt in for a single image, never in comparisons.
    const sarOptions = { water: !urbanComparison && layers.water, radar: !urbanComparison && !waterComparison && layers.radar === true };
    const optical = layers.satellite ? urban.layers.filter(isSatellite) : [];
    const nextOpticalKey = optical.map(layer => layer.url).join('|');
    if (nextOpticalKey !== opticalKey) {
      groups.optical.clearLayers(); opticalKey = nextOpticalKey;
      for (const layer of optical) addImage(layer.url, layer.bounds, 'optical');
    }
    const observation = layers.urban && urban.observations.find(row=>row.areaId==='monterrey' && row.variable==='built_up_area' && row.date===date);
    const built = observation && urban.layers.find(item => isBuilt(item) && item.date === observation.date);
    const beforeObservation = urbanComparison && layers.urban && beforeDate && urban.observations.find(row=>row.areaId==='monterrey' && row.variable==='built_up_area' && row.date===beforeDate);
    const beforeBuilt = beforeObservation && urban.layers.find(item => isBuilt(item) && item.date === beforeObservation.date);
    syncUrban({ enabled: Boolean(layers.urban), date, beforeDate, compare: Boolean(urbanComparison), after: built || null, before: beforeBuilt || null });
    const browse = layers.nisar && !urbanComparison ? [radarLayerAt(nisar.layers, selected, date)].filter(Boolean) : [];
    const nextNisarKey = browse.map(layer => layer.url).join('|');
    if (nextNisarKey !== nisarKey) {
      groups.nisar.clearLayers(); nisarKey = nextNisarKey;
      for (const layer of browse) addImage(layer.url, layer.bounds, 'nisar');
    }
    const nextSarKey = [sar.generatedAt, selected, date, beforeDate, waterComparison, sarOptions.water, sarOptions.radar].join('|');
    if (nextSarKey === sarKey) { clip(); return; }
    sarKey = nextSarKey;
    const ticket = ++generation;
    for (const name of ['beforeRadar', 'afterRadar', 'beforeWater', 'afterWater']) groups[name].clearLayers();
    const tasks = [];
    for (const reservoir of reservoirs.filter(area=>area.id===selected)) {
      tasks.push(renderSar(radarAt(sar.observations, reservoir.id, date), 'after', sarOptions, ticket));
      if (waterComparison && beforeDate) tasks.push(renderSar(radarAt(sar.observations, reservoir.id, beforeDate), 'before', sarOptions, ticket));
    }
    clip();
    const results = await Promise.allSettled(tasks);
    if (ticket !== generation) return;
    for (const result of results) if (result.status === 'rejected') onError(result.reason.message);
    clip();
  }
  map.on('move zoom resize', clip);
  const observer = new ResizeObserver(() => { map.invalidateSize(); clip(); }); observer.observe(element);
  fitRegion(); select(selected); setBase('satellite');
  return { update, focus, fitRegion, select, setBase, retryLayer, setDivider(value) { divider = value; clip(); },
    destroy() { destroyed = true; generation += 1; urbanGeneration += 1; for (const record of urbanRecords.values()) { clearUrbanTimers(record); removeUrbanImage(record); } urbanRecords.clear(); observer.disconnect(); map.remove(); } };
}
