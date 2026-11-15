import { latestAt, latestLayerAt, escapeHtml } from './aqua-data.mjs';

const NASA_CONTEXT_DATE = '2026-11-04';
const isSatellite = layer => layer.role === 'satellite_context' || layer.id.startsWith('satellite-');
const isBuilt = layer => layer.role === 'built_up_surface' || layer.id.startsWith('ghsl-built-');

export function createAquaMap(element, { reservoirs, onSelect, onError }) {
  if (!window.L) throw new Error('No se pudo cargar Leaflet. Los registros oficiales siguen disponibles.');
  const L = window.L;
  const map = L.map(element, { zoomControl: false, scrollWheelZoom: false, minZoom: 6, maxZoom: 17, preferCanvas: false });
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
  const groups = Object.fromEntries(Object.keys(panes).map(name => [name, L.layerGroup().addTo(map)]));
  const waterRenderers = { beforeWater: L.svg({ pane: 'beforeWater' }), afterWater: L.svg({ pane: 'afterWater' }) };
  const geometryCache = new Map();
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
    map.fitBounds([[s, w], [n, e]], { padding: [30, 30], animate: false });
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
    image.on('error', () => onError('No se pudo cargar una imagen local. Recarga la página o consulta el registro de evidencia.'));
    image.addTo(groups[pane]);
  }
  async function renderSar(observation, side, options, ticket) {
    if (!observation) return;
    const assets = observation.assets ?? {};
    if (options.radar) addImage(assets.radarImage, assets.bounds, `${side}Radar`, .95);
    if (!options.water || !Number.isFinite(observation.value) || ['failed_quality', 'unavailable'].includes(observation.quality) || !assets.maskGeojson) return;
    const geojson = await geometry(assets.maskGeojson);
    if (ticket !== generation) return;
    const pane = `${side}Water`;
    L.geoJSON(geojson, { pane, renderer: waterRenderers[pane], interactive: false,
      style: { color: '#62e2f4', weight: 1.2, opacity: .9, fillColor: '#2fcce6', fillOpacity: .52 } }).addTo(groups[pane]);
  }
  async function update({ sar, urban, nisar = { layers: [] }, date, beforeDate, compare, comparisonKind = 'water', layers }) {
    comparison = compare;
    comparisonMode = comparisonKind === 'urban' ? 'urban' : 'water';
    const urbanComparison = compare && comparisonMode === 'urban';
    const waterComparison = compare && comparisonMode === 'water';
    const sarOptions = { water: !urbanComparison && layers.water, radar: !urbanComparison && layers.radar };
    const optical = layers.satellite ? urban.layers.filter(isSatellite) : [];
    const nextOpticalKey = optical.map(layer => layer.url).join('|');
    if (nextOpticalKey !== opticalKey) {
      groups.optical.clearLayers(); opticalKey = nextOpticalKey;
      for (const layer of optical) addImage(layer.url, layer.bounds, 'optical');
    }
    const observation = layers.urban && latestAt(urban.observations, 'monterrey', 'built_up_area', date);
    const built = observation && urban.layers.find(item => isBuilt(item) && item.date === observation.date);
    const beforeObservation = urbanComparison && layers.urban && beforeDate && latestAt(urban.observations, 'monterrey', 'built_up_area', beforeDate);
    const beforeBuilt = beforeObservation && urban.layers.find(item => isBuilt(item) && item.date === beforeObservation.date);
    const urbanAssetKey = layer => layer ? [layer.id, layer.date, layer.url, layer.bounds] : null;
    const nextUrbanKey = JSON.stringify([urbanAssetKey(beforeBuilt), urbanAssetKey(built), Boolean(urbanComparison)]);
    if (nextUrbanKey !== urbanKey) {
      groups.beforeUrban.clearLayers(); groups.urban.clearLayers(); urbanKey = nextUrbanKey;
      if (beforeBuilt) addImage(beforeBuilt.url, beforeBuilt.bounds, 'beforeUrban', .88);
      if (built) addImage(built.url, built.bounds, 'urban', .88);
    }
    const browse = layers.nisar && !urbanComparison ? reservoirs.map(area => latestLayerAt(nisar.layers, area.id, date)).filter(Boolean) : [];
    const nextNisarKey = browse.map(layer => layer.url).join('|');
    if (nextNisarKey !== nisarKey) {
      groups.nisar.clearLayers(); nisarKey = nextNisarKey;
      for (const layer of browse) addImage(layer.url, layer.bounds, 'nisar');
    }
    const nextSarKey = [sar.generatedAt, date, beforeDate, waterComparison, sarOptions.water, sarOptions.radar].join('|');
    if (nextSarKey === sarKey) { clip(); return; }
    sarKey = nextSarKey;
    const ticket = ++generation;
    for (const name of ['beforeRadar', 'afterRadar', 'beforeWater', 'afterWater']) groups[name].clearLayers();
    const tasks = [];
    for (const reservoir of reservoirs) {
      tasks.push(renderSar(latestAt(sar.observations, reservoir.id, 'surface_water_area', date), 'after', sarOptions, ticket));
      if (waterComparison && beforeDate) tasks.push(renderSar(latestAt(sar.observations, reservoir.id, 'surface_water_area', beforeDate), 'before', sarOptions, ticket));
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
  return { update, focus, fitRegion, select, setBase, setDivider(value) { divider = value; clip(); },
    destroy() { observer.disconnect(); map.remove(); } };
}
