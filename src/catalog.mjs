import { COLLECTIONS } from './config.mjs';

function validRing(ring) {
  if (!Array.isArray(ring) || ring.length < 4 || !ring.every(point => Array.isArray(point)
    && point.length === 2 && point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90)) return false;
  if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) return false;
  const twiceArea = ring.slice(1).reduce((sum, point, index) => sum
    + ring[index][0] * point[1] - point[0] * ring[index][1], 0);
  return Math.abs(twiceArea) > 1e-12;
}

// CMR serializes polygon coordinates latitude-first, unlike GeoJSON.
export function cmrGeometry(entry) {
  if (!Array.isArray(entry?.polygons)) return null;
  const polygons = [];
  for (const group of entry.polygons ?? []) {
    for (const text of Array.isArray(group) ? group : [group]) {
      if (typeof text !== 'string' || !text.trim()) continue;
      const values = text.trim().split(/\s+/).map(Number);
      if (values.length < 6 || values.length % 2 || values.some(v => !Number.isFinite(v))) continue;
      const ring = [];
      for (let i = 0; i < values.length; i += 2) ring.push([values[i + 1], values[i]]);
      if (ring.some(([lon, lat]) => Math.abs(lon) > 180 || Math.abs(lat) > 90)) continue;
      if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) ring.push([...ring[0]]);
      if (!validRing(ring)) continue;
      polygons.push([ring]);
    }
  }
  if (!polygons.length) return null;
  return polygons.length === 1 ? { type: 'Polygon', coordinates: polygons[0] }
    : { type: 'MultiPolygon', coordinates: polygons };
}

function insideRing(ring, [x, y]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const cross = (x - xi) * (yj - yi) - (y - yi) * (xj - xi);
    if (Math.abs(cross) < 1e-10 && x >= Math.min(xi, xj) && x <= Math.max(xi, xj)
      && y >= Math.min(yi, yj) && y <= Math.max(yi, yj)) return true;
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Local planar test is appropriate for these small footprints in Nuevo León.
// This is metadata coverage, not a valid-pixel mask or global geodesic algorithm.
export function coversPoint(geometry, point) {
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) return null;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  if (!Array.isArray(polygons) || !polygons.length || !polygons.every(rings => Array.isArray(rings)
    && rings.length > 0 && rings.every(validRing))) return null;
  return polygons.some(rings => insideRing(rings[0], point) && !rings.slice(1).some(ring => insideRing(ring, point)));
}

export function normalizeGranule(entry, reservoir) {
  const geometry = cmrGeometry(entry);
  const size = Number(entry.granule_size);
  return {
    id: entry.id, title: entry.producer_granule_id ?? entry.title ?? entry.id,
    start: entry.time_start ?? null, end: entry.time_end ?? null,
    geometry, coversReferencePoint: coversPoint(geometry, reservoir.point),
    sizeMB: entry.granule_size != null && Number.isFinite(size) ? size : null,
    links: (entry.links ?? []).filter(link => {
      try { return !link.inherited && new URL(link.href).protocol === 'https:'; } catch { return false; }
    }).map(({ href, rel, title }) => ({ href, rel: rel ?? '', title: title ?? href })),
  };
}

export async function queryCollection(collection, reservoir, { fetchImpl = fetch, pageSize = 200, maxPages = 50 } = {}) {
  const url = new URL('https://cmr.earthdata.nasa.gov/search/granules.json');
  url.search = new URLSearchParams({ collection_concept_id: collection.id,
    bounding_box: reservoir.bbox.join(','), page_size: String(pageSize), sort_key: 'start_date' });
  const queryUrl = url.href;
  const granules = new Map();
  const queries = [];
  let searchAfter, totalHits = null, complete = false;
  for (let page = 1; page <= maxPages; page++) {
    const headers = { Accept: 'application/json', 'Client-Id': 'waterpulse-nl' };
    if (searchAfter) headers['CMR-Search-After'] = searchAfter;
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`NASA CMR respondió HTTP ${response.status} (${collection.shortName}).`);
    const body = await response.json();
    const entries = body.feed?.entry;
    if (!Array.isArray(entries)) throw new Error('NASA CMR devolvió un catálogo no reconocido.');
    const hits = response.headers.get('CMR-Hits');
    if (totalHits === null && hits !== null && /^\d+$/.test(hits) && Number.isSafeInteger(Number(hits))) totalHits = Number(hits);
    queries.push({ url: url.href, searchAfter: searchAfter ?? null, returned: entries.length });
    for (const entry of entries) {
      if (!entry.id) throw new Error('NASA CMR devolvió un registro sin identificador.');
      granules.set(entry.id, normalizeGranule(entry, reservoir));
    }
    if (totalHits !== null && granules.size > totalHits) throw new Error('NASA CMR devolvió un conteo inconsistente con los registros recibidos.');
    if (entries.length < pageSize || (totalHits !== null && granules.size >= totalHits)) {
      complete = totalHits === null || granules.size >= totalHits;
      break;
    }
    const next = response.headers.get('CMR-Search-After');
    if (next && next === searchAfter) break;
    searchAfter = next;
    if (!searchAfter) url.searchParams.set('page_num', String(page + 1));
  }
  return { ...collection, queryUrl, queries, totalHits: totalHits ?? (complete ? granules.size : null), complete,
    granules: [...granules.values()].sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '')) };
}

export async function fetchCatalog(reservoir, options = {}) {
  const results = await Promise.allSettled(COLLECTIONS.map(collection => queryCollection(collection, reservoir, options)));
  const collections = results.map((result, index) => result.status === 'fulfilled' ? result.value : {
    ...COLLECTIONS[index], totalHits: null, complete: false, granules: [], error: result.reason.message,
  });
  if (collections.every(collection => collection.error)) throw new Error(collections[0].error);
  const partial = collections.some(collection => !collection.complete);
  return { schemaVersion: 1, generatedAt: new Date().toISOString(), reservoir, source: 'live', collections,
    ...(partial ? { warning: 'Consulta parcial: hay colecciones incompletas o que no respondieron.' } : {}) };
}
