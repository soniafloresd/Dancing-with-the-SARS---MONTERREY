import { COLLECTIONS } from './config.mjs';

import {cmrGeometry,coversPoint} from '../public/cmr-footprint.mjs';
export {cmrGeometry,coversPoint};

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
