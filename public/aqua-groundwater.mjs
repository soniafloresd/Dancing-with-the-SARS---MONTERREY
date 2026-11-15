import { escapeHtml as e, labelDate, number, safeUrl } from './aqua-data.mjs';

const COLORS = { deficit: '#f3b379', positive: '#66e5ac', balanced: '#52d6ed', unavailable: '#73879a' };
// Public map services: geographic context only; their mosaics have varying acquisition dates.
const IMAGERY_URL = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const PLACES_URL = 'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const STREET_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
let instance = 0;
export function groundwaterBalance(record) {
  const value = record?.availabilityHm3Year;
  if (!Number.isFinite(value)) return { key: 'unavailable', label: 'Balance no publicado', value: null };
  return value < 0 ? { key: 'deficit', label: 'Déficit en el balance oficial', value }
    : value > 0 ? { key: 'positive', label: 'Disponibilidad oficial positiva', value }
      : { key: 'balanced', label: 'Sin disponibilidad adicional', value };
}
const link = (url, title) => safeUrl(url) ? `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(title)} ↗</a>` : `<span>${e(title)}: enlace no disponible</span>`;
const metric = value => Number.isFinite(value) ? `${number(value, 3)} <small>hm³/año</small>` : '<span class="gw-unavailable">No publicado</span>';

export function createGroundwater(container, { fetcher = globalThis.fetch, leaflet = container?.ownerDocument.defaultView.L, indexUrl = '/data/groundwater/index.json', geometryUrl = '/data/groundwater/aquifers.geojson' } = {}) {
  if (!container) throw Error('Groundwater explorer needs a container');
  const id = `groundwater-${++instance}`, win = container.ownerDocument.defaultView;
  let index = {}, records = new Map(), areas = new Map(), selected = '1906', map = null, geoLayer = null, paths = new Map(), labels = new Map(), baseLayers = [], baseVersion = 0, destroyed = false, generation = 0, observer;
  container.innerHTML = `<section class="gw-explorer" aria-label="Explorador de acuíferos oficiales">
    <div class="gw-toolbar"><label for="${id}-select">Elige un acuífero<select id="${id}-select" data-gw-select disabled><option>Cargando acuíferos…</option></select></label><button type="button" data-gw-all disabled>Ver todos en el mapa</button></div>
    <div class="gw-load-status" role="status" aria-live="polite"><span data-gw-load>Cargando límites y balances oficiales…</span><button type="button" data-gw-retry hidden>Reintentar carga</button></div>
    <div class="gw-layout"><div class="gw-map-column"><div class="gw-map-frame"><div data-gw-map class="gw-map" role="region" aria-label="Límites oficiales de acuíferos de Nuevo León"></div><p class="gw-zone-indicator" data-gw-zone aria-live="polite">Preparando la zona seleccionada…</p></div>
      <p class="gw-map-caption" data-gw-map-caption>Límites oficiales · mapa vectorial.</p>
      <div class="gw-basemap-feedback"><p data-gw-basemap-status class="gw-note" role="status"></p><button type="button" data-gw-basemap-retry hidden>Reintentar fondo</button></div>
      <ul class="gw-legend" aria-label="Leyenda del balance anual"><li><i style="--gw-color:${COLORS.deficit}"></i>Déficit oficial</li><li><i style="--gw-color:${COLORS.positive}"></i>Positivo</li><li><i style="--gw-color:${COLORS.balanced}"></i>Sin disponibilidad adicional</li><li><i style="--gw-color:${COLORS.unavailable}"></i>Sin balance</li><li><i class="gw-selected-swatch"></i>Seleccionado</li></ul>
      <p data-gw-map-status class="gw-note" role="status"></p><p data-gw-geometry-source class="gw-note"></p></div>
      <aside data-gw-summary class="gw-summary" aria-live="polite" aria-atomic="true"><p>Preparando el balance del acuífero…</p></aside></div>
    <div class="gw-disclosures"><details class="gw-method"><summary>¿Cómo sabemos esto?</summary>
      <p>Disponibilidad anual = recarga (R) − descarga natural comprometida (DNC) − volumen de extracción de aguas subterráneas (VEAS), según la metodología oficial.</p>
      <p>VEAS es un volumen administrativo de la fuente; no una medición de bombeo en tiempo real. El balance no cuantifica el agua físicamente almacenada ni predice cuándo se agotaría.</p><p data-gw-cutoff class="gw-note"></p><div data-gw-sources class="gw-source-list"></div>
      <div class="gw-future"><strong>Potencial de recarga — exploratorio</strong><p>Faltan datos verificados de cobertura del suelo, pendiente, geología y lluvia, además de registros piezométricos y validación de la metodología local.</p><button type="button" disabled>No disponible: faltan datos validados</button></div>
    </details><div class="gw-radar"><button type="button" data-gw-radar aria-expanded="false" aria-controls="${id}-radar">¿Qué nos dice el radar?</button><div id="${id}-radar" data-gw-radar-explanation hidden><p>InSAR puede detectar desplazamientos de la superficie en la línea de visión del satélite; la relación con el agua subterránea es indirecta y puede tener varias causas.</p><p>SAR no detecta directamente agua profunda, y un hundimiento no demuestra por sí solo extracción de agua.</p><p>InSAR local todavía no integrado: existen productos OPERA catalogados sobre Monterrey; este mapa no representa pozos ni mediciones radar de reservas.</p><p>Ejemplo catalogado: referencia del 21 jul 2025 y observación del 17 ene 2026. Falta descargar y validar el raster y su máscara de calidad con acceso NASA Earthdata.</p><div class="gw-source-list">${link('https://nisar.jpl.nasa.gov/mission/get-to-know-sar/interferometry/', 'NASA/JPL · interferometría')}${link('https://www.jpl.nasa.gov/go/opera/products/disp-product-suite/', 'NASA/JPL · OPERA DISP')}${link('https://search.earthdata.nasa.gov/search/granules?p=C3294057315-ASF', 'Catálogo NASA Earthdata')}</div></div></div></div>
  </section>`;
  const query = selector => container.querySelector(selector), selectControl = query('[data-gw-select]'), mapElement = query('[data-gw-map]');
  const explanation = status => status.key === 'unavailable' ? 'No tenemos un balance oficial publicado para este acuífero. Sus límites, si están disponibles, permiten ubicarlo sin atribuirle una cantidad de agua.'
    : status.key === 'deficit' ? 'El balance anual es negativo: el estudio no reporta disponibilidad para nuevas concesiones. Esto no mide cuánta agua permanece bajo tierra hoy.'
      : status.key === 'positive' ? 'La fuente reporta disponibilidad administrativa anual positiva. No representa una reserva medida ni asegura el abastecimiento.'
        : 'La fuente reporta un balance anual de cero, sin disponibilidad adicional. No significa que el acuífero esté vacío.';
  function renderSummary() {
    const record = records.get(selected), area = areas.get(selected), status = groundwaterBalance(record);
    query('[data-gw-zone]').textContent = selected ? `Zona seleccionada: ${record?.name ?? area?.name ?? selected} · ${selected}` : 'No hay una zona disponible para seleccionar.';
    query('[data-gw-summary]').innerHTML = `<p class="gw-eyebrow">ACUÍFERO ${e(selected || 'SIN SELECCIÓN')}</p><h3>${e(record?.name ?? area?.name ?? 'Sin datos disponibles')}</h3><span class="gw-state" data-state="${status.key}">${e(status.label)}</span><p class="gw-primary-label">Disponibilidad media anual publicada</p><p class="gw-primary" data-gw-availability>${metric(status.value)}</p><p class="gw-explanation">${explanation(status)}</p><p class="gw-publication">${record?.publicationDate ? `Publicado ${e(labelDate(record.publicationDate))}` : 'Fecha de publicación no disponible'} · ${link(record?.sourceUrl, 'Fuente oficial')}</p><dl class="gw-components"><div><dt>Recarga anual</dt><dd>${metric(record?.rechargeHm3Year)}</dd></div><div><dt>Descarga natural comprometida</dt><dd>${metric(record?.naturalDischargeHm3Year)}</dd></div><div><dt>Extracción considerada</dt><dd>${metric(record?.extractionHm3Year)}</dd></div></dl>`;
    query('[data-gw-cutoff]').textContent = [record?.reportYear && `Estudio ${record.reportYear}`, record?.publicationDate && `Publicación ${labelDate(record.publicationDate)}`, record?.repdaCutoffDate && `Corte REPDA ${labelDate(record.repdaCutoffDate)}`].filter(Boolean).join(' · ');
    query('[data-gw-sources]').innerHTML = [...(Array.isArray(index.sources) ? index.sources : [])].map(source => link(source.url ?? source.sourceUrl, source.title ?? source.name ?? 'Fuente oficial')).join('');
    for (const [key, path] of paths) {
      path.setStyle({ color: key === selected ? '#edf9ff' : COLORS[groundwaterBalance(records.get(key)).key], weight: key === selected ? 3 : 1.5, fillColor: COLORS[groundwaterBalance(records.get(key)).key], fillOpacity: key === selected ? .22 : .12 });
      path.getElement()?.setAttribute('aria-pressed', String(key === selected));
      if (key === selected) path.bringToFront();
    }
    updateLabels();
    if (map) query('[data-gw-map-status]').textContent = paths.has(selected) ? 'Nombres oficiales de acuíferos · acércate para ver más zonas. Selecciona un nombre, un límite o usa el selector.' : 'No tenemos un límite oficial disponible para este acuífero; el balance conserva su propia fuente.';
  }
  function updateLabels() {
    if (!map) return;
    const size = map.getSize(), occupied = [{left:0,top:0,right:size.x,bottom:65}];
    const ordered = [...labels].sort(([a],[b]) => a === selected ? -1 : b === selected ? 1 : a.localeCompare(b));
    for (const [key, marker] of ordered) {
      const element = marker.getElement(); if (!element) continue;
      const point = map.latLngToContainerPoint(marker.getLatLng());
      const width = 164, height = 44, box = {left:point.x-width/2,top:point.y-height/2,right:point.x+width/2,bottom:point.y+height/2};
      const inside = point.x >= 0 && point.x <= size.x && point.y >= 0 && point.y <= size.y;
      const overlaps = occupied.some(other => box.left < other.right+8 && box.right+8 > other.left && box.top < other.bottom+6 && box.bottom+6 > other.top);
      const visible = key === selected || (inside && !overlaps);
      element.hidden = !visible; element.setAttribute('aria-hidden',String(!visible));
      element.setAttribute('aria-pressed',String(key === selected)); element.classList.toggle('is-selected',key === selected);
      if (visible) occupied.push(box);
    }
  }
  function setBasemap(mode = 'satellite', reason = '') {
    if (!map || destroyed) return;
    const L = leaflet ?? win.L, version = ++baseVersion;
    for (const layer of baseLayers) map.removeLayer(layer);
    baseLayers = [];
    const status = query('[data-gw-basemap-status]'), retry = query('[data-gw-basemap-retry]');
    status.dataset.state = mode; retry.hidden = mode === 'satellite';
    query('[data-gw-map-caption]').innerHTML = mode === 'satellite'
      ? `Fondo satelital de referencia: ${link('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer','Esri World Imagery')}. Mosaico de fechas variables; no corresponde a la fecha del balance ni mide agua subterránea.`
      : mode === 'map' ? `Mapa geográfico de referencia: ${link('https://www.openstreetmap.org/copyright','OpenStreetMap')}. Los nombres de localidades ayudan a ubicar los acuíferos; no representan mediciones de agua subterránea.`
        : 'Fondo no disponible. Se conservan los límites y nombres oficiales de los acuíferos, su escala y sus balances.';
    status.textContent = reason || (mode === 'satellite' ? 'Cargando el fondo satelital y los nombres de localidades…' : 'Cargando el mapa geográfico…');
    if (mode === 'vector') return;
    const sources = mode === 'satellite' ? [
      {url:IMAGERY_URL,pane:'tilePane',attribution:'Powered by <a href="https://www.esri.com/">Esri</a> · Esri, Vantor, Earthstar Geographics, and the GIS User Community'},
      {url:PLACES_URL,pane:'gw-places',attribution:'Nombres: <a href="https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer">Esri, HERE, Garmin</a>, &copy; OpenStreetMap contributors, and the GIS user community'}
    ] : [{url:STREET_URL,pane:'tilePane',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}];
    const loaded = new Set(); let placesUnavailable = false;
    for (const source of sources) {
      if(version !== baseVersion)break;
      const layer = L.tileLayer(source.url,{pane:source.pane,maxZoom:19,maxNativeZoom:19,keepBuffer:1,updateWhenIdle:true,attribution:source.attribution});
      let active = true;
      layer.on('tileloadstart',event=>{if(event.tile)event.tile.style.visibility='hidden';});
      layer.on('tileload',event=>{
        if (version !== baseVersion || destroyed || !active) return;
        if(event.tile)event.tile.style.visibility='visible'; loaded.add(source.url);
        if(placesUnavailable)status.textContent='Fondo satelital activo; los nombres de localidades no están disponibles. Se conservan los nombres oficiales de los acuíferos.';
        else if(loaded.size===sources.length)status.textContent=mode==='satellite'?'Fondo satelital y nombres de localidades activos.':'Mapa geográfico activo. Los límites oficiales y balances no cambiaron.';
      });
      layer.on('tileerror',event=>{
        if(event.tile){event.tile.style.visibility='hidden';event.tile.setAttribute('aria-hidden','true');}
        if(version !== baseVersion || destroyed || !active)return;
        active = false;
        if(source.pane==='gw-places'){
          placesUnavailable=true;map.removeLayer(layer);baseLayers=baseLayers.filter(item=>item!==layer);
          status.textContent='Los nombres de localidades no están disponibles. El fondo satelital y los nombres oficiales de acuíferos se conservan.';
          retry.hidden=false;return;
        }
        setBasemap(mode==='satellite'?'map':'vector',mode==='satellite'?'No se pudo cargar el fondo satelital. Mostrando un mapa geográfico de respaldo.':'Sin conexión al fondo: los límites, nombres y balances oficiales siguen disponibles.');
      });
      baseLayers.push(layer); layer.addTo(map);
    }
  }
  function select(value, focusMap = true) {
    const key = String(value);
    if (!areas.has(key) && !records.has(key)) return false;
    selected = key; selectControl.value = key; renderSummary();
    const path = paths.get(key);
    if (focusMap && path && map) map.fitBounds(path.getBounds(), { padding: [35, 35], maxZoom: 10, animate: false });
    return true;
  }
  function drawGeometry(geometry) {
    paths.clear();
    for(const marker of labels.values())marker.remove(); labels.clear();
    if (geoLayer && map) { map.removeLayer(geoLayer); geoLayer = null; }
    query('[data-gw-all]').disabled = true;
    const L = leaflet ?? win.L;
    if (!L) { query('[data-gw-map-status]').textContent = 'El mapa no pudo iniciarse. Puedes consultar los balances con el selector.'; query('[data-gw-retry]').hidden = false; return; }
    if (!geometry?.features?.length) { query('[data-gw-map-status]').textContent = 'No hay límites oficiales disponibles. Los balances pueden consultarse por separado.'; return; }
    try {
      if (!map) {
        map = L.map(mapElement, { scrollWheelZoom: false, zoomControl: true, attributionControl: true, preferCanvas: false, minZoom:3, maxZoom:19 }).setView([25.5, -100], 7);
        L.control.scale({ imperial: false }).addTo(map);
        map.attributionControl.addAttribution('Límites: CONAGUA');
        map.createPane('gw-places').style.zIndex = '450'; map.getPane('gw-places').style.pointerEvents='none';
        map.createPane('gw-zones').style.zIndex = '610';
        map.on('zoomend moveend resize',updateLabels);
        if (win.ResizeObserver) { observer = new win.ResizeObserver(() => map?.invalidateSize({pan:false})); observer.observe(mapElement); }
      }
      geoLayer = L.geoJSON(geometry, { onEachFeature(feature, layer) {
        const key = String(feature.properties.id), name = feature.properties.name ?? key;
        paths.set(key, layer);
        layer.bindTooltip(e(`${name} · ${key}`), { className: 'gw-tooltip', sticky: true });
        layer.on('click', () => select(key));
      } }).addTo(map);
      for (const [key, path] of paths) {
        const name=areas.get(key)?.name ?? key;
        const marker=L.marker(path.getCenter(),{pane:'gw-zones',keyboard:true,title:`Zona: ${name} · ${key}`,icon:L.divIcon({className:'gw-zone-label',html:`<span>${e(name)}</span>`,iconSize:[164,44],iconAnchor:[82,22]})}).addTo(map);
        labels.set(key,marker);marker.on('click',()=>select(key));
        marker.getElement().dataset.gwZoneId=key;marker.getElement().setAttribute('aria-label',`Seleccionar zona ${name} · ${key}`);
        const element = path.getElement();
        if (!element) continue;
        element.setAttribute('tabindex', '0'); element.setAttribute('role', 'button');
        element.setAttribute('aria-label', `Seleccionar acuífero ${areas.get(key)?.name ?? key}`);
        element.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(key); } });
      }
      query('[data-gw-all]').disabled = !geoLayer.getBounds().isValid();
      const selectedPath=paths.get(selected);
      if(selectedPath)map.fitBounds(selectedPath.getBounds(),{padding:[35,35],maxZoom:10,animate:false});
      else if (!query('[data-gw-all]').disabled) map.fitBounds(geoLayer.getBounds(), { padding: [25, 25], animate: false });
      // Start tile requests only after the selected zone is in view.
      if(!baseLayers.length)setBasemap('satellite');
    } catch {
      query('[data-gw-map-status]').textContent = 'No se pudieron dibujar los límites oficiales. Los balances siguen disponibles en el selector.';
      query('[data-gw-retry]').hidden = false;
      paths.clear();
    }
  }
  async function read(url) {
    const response = await fetcher(url);
    if (!response.ok) throw Error('Fuente no disponible');
    return response.json();
  }
  async function reload() {
    const request = ++generation;
    query('[data-gw-load]').textContent = 'Cargando límites y balances oficiales…'; query('[data-gw-retry]').hidden = true;
    container.setAttribute('aria-busy', 'true');
    const [balances, boundaries] = await Promise.allSettled([read(indexUrl), read(geometryUrl)]);
    if (destroyed || request !== generation) return;
    index = balances.status === 'fulfilled' && Array.isArray(balances.value?.records) ? balances.value : {};
    records = new Map((index.records ?? []).filter(row => row?.id).map(row => [String(row.id), row]));
    const geometry = boundaries.status === 'fulfilled' && boundaries.value?.type === 'FeatureCollection' ? boundaries.value : null;
    const features = (geometry?.features ?? []).filter(feature => feature?.properties?.id && ['Polygon', 'MultiPolygon'].includes(feature.geometry?.type));
    areas = new Map(features.map(feature => [String(feature.properties.id), feature.properties]));
    const options = [...new Set([...areas.keys(), ...records.keys()])].sort((a, b) => (records.get(a)?.name ?? areas.get(a)?.name ?? a).localeCompare(records.get(b)?.name ?? areas.get(b)?.name ?? b, 'es'));
    selectControl.innerHTML = options.length ? options.map(key => `<option value="${e(key)}">${e(records.get(key)?.name ?? areas.get(key)?.name ?? key)} · ${e(key)}</option>`).join('') : '<option value="">No hay acuíferos disponibles</option>';
    selectControl.disabled = !options.length;
    if (!options.includes(selected)) selected = options.includes('1906') ? '1906' : options[0] ?? '';
    const failures = [!Array.isArray(index.records) && 'No se pudo cargar el balance oficial.', !geometry && 'No se pudieron cargar los límites oficiales.'].filter(Boolean);
    query('[data-gw-load]').textContent = failures.join(' ') || `${options.length} acuíferos en el archivo. Cada balance conserva su fecha de publicación.`;
    query('[data-gw-retry]').hidden = !failures.length;
    drawGeometry({ ...(geometry ?? {}), type: 'FeatureCollection', features });
    const source = index.geometrySource ?? geometry?.geometrySource;
    query('[data-gw-geometry-source]').innerHTML = source ? `${link(source.url, source.title ?? 'Límites oficiales')}${source.publicationDate ? ` · ${e(labelDate(source.publicationDate))}` : ''}` : '';
    if (selected) select(selected); else renderSummary();
    container.setAttribute('aria-busy', 'false');
  }
  selectControl.addEventListener('change', event => select(event.target.value));
  query('[data-gw-all]').addEventListener('click', () => { if (map && geoLayer?.getBounds().isValid()) map.fitBounds(geoLayer.getBounds(), { padding: [25, 25], animate: false }); });
  query('[data-gw-retry]').addEventListener('click', reload);
  query('[data-gw-basemap-retry]').addEventListener('click',()=>setBasemap('satellite'));
  query('[data-gw-radar]').addEventListener('click', event => {
    const panel = query('[data-gw-radar-explanation]'); panel.hidden = !panel.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
  });
  const ready = reload();
  return { ready, reload, select, destroy() { destroyed = true; generation++; baseVersion++; observer?.disconnect(); map?.remove(); map = null; container.replaceChildren(); } };
}

if (typeof document !== 'undefined') {
  const container = document.getElementById('groundwater-module');
  if (container) createGroundwater(container);
}
