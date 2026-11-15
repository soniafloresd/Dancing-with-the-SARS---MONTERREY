import { escapeHtml as e, labelDate, number, safeUrl } from './aqua-data.mjs';

const COLORS = { deficit: '#f3b379', positive: '#66e5ac', balanced: '#52d6ed', unavailable: '#73879a' };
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
const validContext = layer => typeof layer?.url === 'string' && layer.url.startsWith('/data/') && safeUrl(layer.metadata)
  && /^\d{4}-\d{2}-\d{2}T/.test(layer.date ?? '') && Number.isFinite(Date.parse(layer.date))
  && Array.isArray(layer.bounds) && layer.bounds.length === 2
  && layer.bounds.every(point => Array.isArray(point) && point.length === 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]) && Math.abs(point[0]) <= 90 && Math.abs(point[1]) <= 180)
  && layer.bounds[0][0] < layer.bounds[1][0] && layer.bounds[0][1] < layer.bounds[1][1];

export function createGroundwater(container, { fetcher = globalThis.fetch, leaflet = container?.ownerDocument.defaultView.L, indexUrl = '/data/groundwater/index.json', geometryUrl = '/data/groundwater/aquifers.geojson' } = {}) {
  if (!container) throw Error('Groundwater explorer needs a container');
  const id = `groundwater-${++instance}`, win = container.ownerDocument.defaultView;
  let index = {}, records = new Map(), areas = new Map(), selected = '1906', map = null, geoLayer = null, contextImage = null, paths = new Map(), destroyed = false, generation = 0, observer;
  container.innerHTML = `<section class="gw-explorer" aria-label="Explorador de acuíferos oficiales">
    <div class="gw-toolbar"><label for="${id}-select">Elige un acuífero<select id="${id}-select" data-gw-select disabled><option>Cargando acuíferos…</option></select></label><button type="button" data-gw-all disabled>Ver todos en el mapa</button></div>
    <div class="gw-load-status" role="status" aria-live="polite"><span data-gw-load>Cargando límites y balances oficiales…</span><button type="button" data-gw-retry hidden>Reintentar carga</button></div>
    <div class="gw-layout"><div class="gw-map-column"><div data-gw-map class="gw-map" role="region" aria-label="Límites oficiales de acuíferos de Nuevo León"></div>
      <p class="gw-map-caption" data-gw-map-caption>Límites oficiales · mapa vectorial.</p>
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
    query('[data-gw-summary]').innerHTML = `<p class="gw-eyebrow">ACUÍFERO ${e(selected || 'SIN SELECCIÓN')}</p><h3>${e(record?.name ?? area?.name ?? 'Sin datos disponibles')}</h3><span class="gw-state" data-state="${status.key}">${e(status.label)}</span><p class="gw-primary-label">Disponibilidad media anual publicada</p><p class="gw-primary" data-gw-availability>${metric(status.value)}</p><p class="gw-explanation">${explanation(status)}</p><p class="gw-publication">${record?.publicationDate ? `Publicado ${e(labelDate(record.publicationDate))}` : 'Fecha de publicación no disponible'} · ${link(record?.sourceUrl, 'Fuente oficial')}</p><dl class="gw-components"><div><dt>Recarga anual</dt><dd>${metric(record?.rechargeHm3Year)}</dd></div><div><dt>Descarga natural comprometida</dt><dd>${metric(record?.naturalDischargeHm3Year)}</dd></div><div><dt>Extracci?n considerada</dt><dd>${metric(record?.extractionHm3Year)}</dd></div></dl>`;
    query('[data-gw-cutoff]').textContent = [record?.reportYear && `Estudio ${record.reportYear}`, record?.publicationDate && `Publicación ${labelDate(record.publicationDate)}`, record?.repdaCutoffDate && `Corte REPDA ${labelDate(record.repdaCutoffDate)}`].filter(Boolean).join(' · ');
    query('[data-gw-sources]').innerHTML = [...(Array.isArray(index.sources) ? index.sources : [])].map(source => link(source.url ?? source.sourceUrl, source.title ?? source.name ?? 'Fuente oficial')).join('');
    for (const [key, path] of paths) {
      path.setStyle({ color: key === selected ? '#edf9ff' : COLORS[groundwaterBalance(records.get(key)).key], weight: key === selected ? 3 : 1.5, fillColor: COLORS[groundwaterBalance(records.get(key)).key], fillOpacity: key === selected ? .48 : .22 });
      path.getElement()?.setAttribute('aria-pressed', String(key === selected));
      if (key === selected) path.bringToFront();
    }
    if (map) query('[data-gw-map-status]').textContent = paths.has(selected) ? 'Selecciona un límite o usa el selector para consultar su balance.' : 'No tenemos un límite oficial disponible para este acuífero; el balance conserva su propia fuente.';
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
    if (geoLayer && map) { map.removeLayer(geoLayer); geoLayer = null; }
    if (contextImage && map) { map.removeLayer(contextImage); contextImage = null; }
    query('[data-gw-map-caption]').textContent = 'Límites oficiales · mapa vectorial.';
    query('[data-gw-all]').disabled = true;
    const L = leaflet ?? win.L;
    if (!L) { query('[data-gw-map-status]').textContent = 'El mapa no pudo iniciarse. Puedes consultar los balances con el selector.'; query('[data-gw-retry]').hidden = false; return; }
    if (!geometry?.features?.length) { query('[data-gw-map-status]').textContent = 'No hay límites oficiales disponibles. Los balances pueden consultarse por separado.'; return; }
    try {
      if (!map) {
        map = L.map(mapElement, { scrollWheelZoom: false, zoomControl: true, attributionControl: true, preferCanvas: false }).setView([25.5, -100], 7);
        L.control.scale({ imperial: false }).addTo(map);
        map.attributionControl.addAttribution('Límites: CONAGUA');
        map.createPane('gw-context').style.zIndex = '350';
        if (win.ResizeObserver) { observer = new win.ResizeObserver(() => map?.invalidateSize({pan:false})); observer.observe(mapElement); }
      }
      const context = index.contextLayer;
      if (validContext(context)) {
        const overlay = L.imageOverlay(context.url, context.bounds, { pane: 'gw-context', opacity: 0, interactive: false, alt: `Referencia satelital de Monterrey del ${labelDate(context.date)}; no mide agua subterránea` });
        contextImage = overlay;
        overlay.on('load', () => {
          if (destroyed || contextImage !== overlay) return;
          overlay.setOpacity(.72);
          query('[data-gw-map-caption]').innerHTML = `Referencia satelital de Monterrey · ${e(labelDate(context.date))} · no mide agua subterránea. ${link(context.metadata, 'Fuente y metadatos')} Fuera de la imagen se muestran solo límites vectoriales.`;
        });
        overlay.on('error', () => {
          if (destroyed || contextImage !== overlay) return;
          overlay.getElement()?.setAttribute('hidden', ''); overlay.remove(); contextImage = null;
          query('[data-gw-map-caption]').textContent = 'Referencia satelital no disponible. Los límites oficiales siguen visibles en el mapa vectorial.';
        });
        overlay.addTo(map);
      }
      geoLayer = L.geoJSON(geometry, { onEachFeature(feature, layer) {
        const key = String(feature.properties.id), name = feature.properties.name ?? key;
        paths.set(key, layer);
        layer.bindTooltip(e(`${name} · ${key}`), { className: 'gw-tooltip', sticky: true });
        layer.on('click', () => select(key));
      } }).addTo(map);
      for (const [key, path] of paths) {
        const element = path.getElement();
        if (!element) continue;
        element.setAttribute('tabindex', '0'); element.setAttribute('role', 'button');
        element.setAttribute('aria-label', `Seleccionar acuífero ${areas.get(key)?.name ?? key}`);
        element.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(key); } });
      }
      query('[data-gw-all]').disabled = !geoLayer.getBounds().isValid();
      if (!query('[data-gw-all]').disabled) map.fitBounds(geoLayer.getBounds(), { padding: [25, 25], animate: false });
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
  query('[data-gw-radar]').addEventListener('click', event => {
    const panel = query('[data-gw-radar-explanation]'); panel.hidden = !panel.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
  });
  const ready = reload();
  return { ready, reload, select, destroy() { destroyed = true; generation++; observer?.disconnect(); map?.remove(); map = null; container.replaceChildren(); } };
}

if (typeof document !== 'undefined') {
  const container = document.getElementById('groundwater-module');
  if (container) createGroundwater(container);
}
