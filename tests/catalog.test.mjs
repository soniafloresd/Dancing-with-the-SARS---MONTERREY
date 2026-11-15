import test from 'node:test';
import assert from 'node:assert/strict';
import { cmrGeometry, coversPoint, normalizeGranule, queryCollection } from '../src/catalog.mjs';

const reservoir = { id: 'cerro-prieto', point: [-99.42, 24.92], bbox: [-99.55, 24.8, -99.3, 25.05] };
const collection = { id: 'C3622241360-ASF', shortName: 'NISAR_L2_GCOV_V1', maturity: 'validated' };
const footprint = { polygons: [['24.8 -99.55 24.8 -99.3 25.05 -99.3 25.05 -99.55 24.8 -99.55']] };
const entry = (id) => ({ id, title: id, time_start: '2026-10-27T01:20:08.000Z', ...footprint });

function response(entries, hits, cursor) {
  const headers = { 'Content-Type': 'application/json', 'CMR-Hits': String(hits) };
  if (cursor) headers['CMR-Search-After'] = cursor;
  return new Response(JSON.stringify({ feed: { entry: entries } }), { headers });
}

test('CMR latitude/longitude pairs become GeoJSON longitude/latitude coordinates', () => {
  const geometry = cmrGeometry(footprint);
  assert.equal(geometry.type, 'Polygon');
  assert.deepEqual(geometry.coordinates[0][0], [-99.55, 24.8]);
  assert.deepEqual(geometry.coordinates[0].at(-1), [-99.55, 24.8]);
  assert.equal(coversPoint(geometry, reservoir.point), true);
});

test('point coverage distinguishes inside, boundary, and bbox-only false positives', () => {
  const geometry = cmrGeometry(footprint);
  assert.equal(coversPoint(geometry, [-99.42, 24.92]), true);
  assert.equal(coversPoint(geometry, [-99.55, 24.92]), true);
  assert.equal(coversPoint(geometry, [-99.55, 24.8]), true);
  assert.equal(coversPoint(geometry, [-99.2, 24.92]), false);
  // In a triangle's bounding box, but outside its actual footprint.
  const triangle = { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [0, 2], [0, 0]]] };
  assert.equal(coversPoint(triangle, [1.8, 1.8]), false);
});

test('separate footprint polygons remain separate and gaps are not covered', () => {
  const geometry = cmrGeometry({ polygons: [
    ['24 -100 24 -99 25 -99 25 -100 24 -100'],
    ['24 -98 24 -97 25 -97 25 -98 24 -98'],
  ] });
  assert.equal(geometry.type, 'MultiPolygon');
  assert.equal(coversPoint(geometry, [-99.5, 24.5]), true);
  assert.equal(coversPoint(geometry, [-97.5, 24.5]), true);
  assert.equal(coversPoint(geometry, [-98.5, 24.5]), false);
});

test('missing or malformed footprints stay unknown instead of claiming no coverage', () => {
  assert.equal(cmrGeometry({}), null);
  assert.equal(cmrGeometry({ polygons: [['not coordinates']] }), null);
  assert.equal(coversPoint(null, reservoir.point), null);
  assert.equal(normalizeGranule({ id: 'G1-ASF' }, reservoir).coversReferencePoint, null);
});

test('normalization preserves source identity and dates while excluding unsafe/inherited links', () => {
  const raw = {
    ...entry('G4409586693-ASF'),
    time_end: '2026-10-27T01:20:42.999Z',
    granule_size: '6450.6063',
    links: [
      { href: 'https://example.nasa.gov/file.h5', rel: 'data', title: 'Download' },
      { href: 'https://example.nasa.gov/collection', inherited: true },
      { href: 'javascript:alert(1)' },
      { href: 'http://example.nasa.gov/insecure' },
      { href: 's3://bucket/file.h5' },
    ],
  };
  const result = normalizeGranule(raw, reservoir);
  assert.equal(result.id, raw.id);
  assert.equal(result.start, raw.time_start);
  assert.equal(result.end, raw.time_end);
  assert.equal(result.coversReferencePoint, true);
  assert.equal(result.sizeMB, 6450.6063);
  assert.deepEqual(result.links.map((link) => link.href), ['https://example.nasa.gov/file.h5']);
  assert.deepEqual(normalizeGranule({ id: 'G2-ASF' }, reservoir).links, []);
});

test('pagination returns all unique granules and keeps a reproducible spatial query', async () => {
  const fetchImpl = async (url, options = {}) => {
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('collection_concept_id'), collection.id);
    assert.equal(parsed.searchParams.get('bounding_box'), reservoir.bbox.join(','));
    const cursor = new Headers(options.headers).get('CMR-Search-After');
    if (!cursor) return response([entry('G1-ASF'), entry('G2-ASF')], 3, 'after-page-one');
    if (cursor === 'after-page-one') return response([entry('G2-ASF'), entry('G3-ASF')], 3, 'after-page-two');
    return response([], 3);
  };
  const result = await queryCollection(collection, reservoir, { fetchImpl, pageSize: 2 });
  assert.deepEqual(result.granules.map((granule) => granule.id).sort(), ['G1-ASF', 'G2-ASF', 'G3-ASF']);
  assert.equal(result.totalHits, 3);
  assert.equal(result.complete, true);
  assert.equal(new URL(result.queryUrl).searchParams.get('bounding_box'), reservoir.bbox.join(','));
});

test('hitting the page limit reports incomplete results instead of a complete inventory', async () => {
  const fetchImpl = async () => response([entry('G1-ASF'), entry('G2-ASF')], 8, 'next-page');
  const result = await queryCollection(collection, reservoir, { fetchImpl, pageSize: 2, maxPages: 1 });
  assert.equal(result.totalHits, 8);
  assert.equal(result.granules.length, 2);
  assert.equal(result.complete, false);
});

test('a valid zero-hit response is complete and has no observations', async () => {
  const result = await queryCollection(collection, reservoir, { fetchImpl: async () => response([], 0) });
  assert.equal(result.totalHits, 0);
  assert.equal(result.complete, true);
  assert.deepEqual(result.granules, []);
});

test('upstream HTTP failures reject rather than masquerading as zero observations', async () => {
  await assert.rejects(queryCollection(collection, reservoir, {
    fetchImpl: async () => new Response('Service unavailable', { status: 503 }),
  }));
});

test('network failures reject rather than masquerading as zero observations', async () => {
  await assert.rejects(queryCollection(collection, reservoir, {
    fetchImpl: async () => { throw new Error('Network unavailable'); },
  }), /Network unavailable/);
});

test('malformed geometry containers remain unknown without crashing the whole collection', () => {
  assert.equal(cmrGeometry({ polygons: {} }), null);
  assert.equal(coversPoint({ type: 'Polygon', coordinates: [] }, reservoir.point), null);
  assert.equal(coversPoint({ type: 'Polygon', coordinates: [[]] }, reservoir.point), null);
});

test('collinear or repeated coordinate rings do not claim valid spatial coverage', () => {
  assert.equal(cmrGeometry({ polygons: [['24 -100 25 -99 26 -98 24 -100']] }), null);
  assert.equal(cmrGeometry({ polygons: [['24 -100 24 -100 24 -100']] }), null);
});

test('an incomplete query without a CMR hit count leaves the total unknown', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ feed: { entry: [entry('G1-ASF')] } }), {
    headers: { 'CMR-Search-After': 'next-page' },
  });
  const result = await queryCollection(collection, reservoir, { fetchImpl, pageSize: 1, maxPages: 1 });
  assert.equal(result.complete, false);
  assert.equal(result.totalHits, null);
  assert.equal(result.granules.length, 1);
});

test('an invalid negative CMR hit count is not represented as an actual total', async () => {
  const result = await queryCollection(collection, reservoir, {
    fetchImpl: async () => response([entry('G1-ASF')], -1, 'next-page'), pageSize: 1, maxPages: 1,
  });
  assert.equal(result.complete, false);
  assert.equal(result.totalHits, null);
});

test('a reported total smaller than returned unique granules rejects the inconsistent inventory', async () => {
  await assert.rejects(queryCollection(collection, reservoir, {
    fetchImpl: async () => response([entry('G1-ASF'), entry('G2-ASF')], 1),
  }));
});

test('a non-integer CMR hit count stays unknown if pagination stops early', async () => {
  const result = await queryCollection(collection, reservoir, {
    fetchImpl: async () => response([entry('G1-ASF')], 1.5, 'next-page'), pageSize: 1, maxPages: 1,
  });
  assert.equal(result.complete, false);
  assert.equal(result.totalHits, null);
});
