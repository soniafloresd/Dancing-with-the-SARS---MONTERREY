import {cmrGeometry, coversPoint} from './cmr-footprint.mjs';
// CMR search identifies candidate Landsat tiles, not clear pixels over the lake.
const COLLECTION = 'C2021957657-LPCLOUD'; // HLSL30 v2.0
const CMR = 'https://cmr.earthdata.nasa.gov/search';
const POINT = '-100.144444,25.432500'; // La Boca reference in src/config.mjs
const SNAPSHOT = '/data/nasa/la-boca-2022.json';

function query(radarDate) {
  const date = radarDate.slice(0, 10);
  if (!['2022-01-09', '2022-07-20', '2022-11-17'].includes(date)) {
    throw new RangeError('Unsupported La Boca radar date');
  }
  const offset = days => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
  const start = offset(-3), end = offset(3);
  const params = new URLSearchParams({
    collection_concept_id: COLLECTION, point: POINT,
    temporal: `${start}T00:00:00.000Z,${end}T23:59:59.999Z`, page_size: '50',
  });
  return { date, start, end, url: `${CMR}/granules.json?${params}` };
}

function parseRecord(search, record) {
  if (record?.url !== search.url || !Number.isFinite(Date.parse(record.fetchedAt)) ||
      !Array.isArray(record.entries) || record.entries.length !== record.hits) {
    throw new Error('Incomplete CMR result');
  }
  const scenes = record.entries.map(entry => {
    const { id, title: name, time_start: date, cloud_cover: cover } = entry;
    if (entry.collection_concept_id !== COLLECTION || !/^G\d+-LPCLOUD$/.test(id) ||
        !/^HLS\.L30\.[A-Z0-9.]+\.v2\.0$/.test(name) || typeof date !== 'string' ||
        !Number.isFinite(Date.parse(date)) || date.slice(0, 10) < search.start || date.slice(0, 10) > search.end) {
      throw new Error('Unexpected HLS granule');
    }
    const footprint=cmrGeometry(entry);
    if (!coversPoint(footprint,POINT.split(',').map(Number))) throw Error('Invalid HLS footprint');
    const value = Number.parseFloat(cover);
    const cloudCover = Number(cover) === value && value >= 0 && value <= 100 ? value : null;
    return { id, name, date, footprint, cloudCover, url: `${CMR}/concepts/${id}.umm_json` };
  });
  if (new Set(scenes.map(s => s.id)).size !== scenes.length) throw new Error('Duplicate HLS granule');
  return { ...search, fetchedAt: record.fetchedAt, scenes, warning: null };
}

// A point and one week fit on a single page. Never save a truncated response.
export async function fetchOpticalRecord(radarDate, fetchImpl = fetch) {
  const search = query(radarDate);
  const response = await fetchImpl(search.url, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
  const hits = response.headers.get('CMR-Hits');
  if (!response.ok || response.headers.get('CMR-Timed-Out') === 'true' || !/^\d+$/.test(hits)) {
    throw new Error('CMR request failed');
  }
  const { feed } = await response.json();
  const entries = feed.entry.map(({ id, title, collection_concept_id, time_start, cloud_cover, polygons }) =>
    ({ id, title, collection_concept_id, time_start, cloud_cover, polygons }));
  const record = { url: search.url, fetchedAt: new Date().toISOString(), hits: Number(hits), entries };
  return { record, result: parseRecord(search, record) };
}

export async function getOptical(radarDate, { refresh = false, fetchImpl = fetch } = {}) {
  const search = query(radarDate);
  if (refresh) {
    try {
      const { result } = await fetchOpticalRecord(radarDate, fetchImpl);
      return { ...result, source: 'live' };
    } catch {
      // Keep the local evidence and its original timestamp on any partial or failed refresh.
    }
  }
  const response = await fetchImpl(SNAPSHOT, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('HLS snapshot unavailable');
  const archive = await response.json();
  return { ...parseRecord(search, archive[search.date]), source: 'snapshot', warning: refresh ? 'cmr-unavailable' : null };
}
