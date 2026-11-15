import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const directory = new URL('../public/data/groundwater/', import.meta.url);
const [index, geometry, snapshot] = await Promise.all(
  ['index.json', 'aquifers.geojson', 'source-snapshot.json'].map(async name =>
    JSON.parse(await readFile(new URL(name, directory), 'utf8'))),
);
const expectedIds = ['1901', '1902', '1903', ...Array.from({ length: 20 }, (_, i) => String(1905 + i))];
const records = new Map(index.records.map(record => [record.id, record]));
const numericFields = ['rechargeHm3Year', 'naturalDischargeHm3Year', 'extractionHm3Year', 'availabilityHm3Year'];
const archiveSha256 = '033084562bf100a6392deb411b47cfd1a7f0862fd6324e5c466b4dd043128ee0';

function polygons(feature) {
  assert.ok(['Polygon', 'MultiPolygon'].includes(feature.geometry.type));
  return feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
}

// Ray casting with explicit boundary handling; polygon holes are excluded below.
function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    const dx = xj - xi, dy = yj - yi;
    if ((dx !== 0 || dy !== 0) && Math.abs((x - xi) * dy - (y - yi) * dx) < 1e-12
      && x >= Math.min(xi, xj) && x <= Math.max(xi, xj)
      && y >= Math.min(yi, yj) && y <= Math.max(yi, yj)) return true;
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function containsPoint(feature, point) {
  return polygons(feature).some(([outer, ...holes]) =>
    pointInRing(point, outer) && !holes.some(hole => pointInRing(point, hole)));
}

// Undirected edges preserve every source vertex and adjacency while allowing
// GeoJSON ring orientation to differ from the original ESRI polygon orientation.
function ringEdges(ring) {
  return ring.slice(1).map((point, i) =>
    [JSON.stringify(ring[i]), JSON.stringify(point)].sort().join('|')).sort();
}

function officialUrl(url) {
  const parsed = new URL(url);
  assert.equal(parsed.protocol, 'https:');
  assert.equal(parsed.hostname, 'sigagis.conagua.gob.mx');
}

test('all official Nuevo León aquifers have unique, matching identities across records, geometry and source evidence', () => {
  const sets = [index.records.map(row => row.id), geometry.features.map(feature => feature.properties.id),
    snapshot.features.map(feature => feature.id), snapshot.stateTableCrosscheck.rows.map(row => row[0])];
  for (const ids of sets) {
    assert.equal(ids.length, 23);
    assert.equal(new Set(ids).size, 23);
    assert.deepEqual([...ids].sort(), expectedIds);
  }
  assert.equal(index.recordCount, 23);
  assert.equal(index.geometryCount, 23);
  assert.equal(snapshot.selectedFeatureCount, 23);
  assert.equal(snapshot.sourceFeatureCount, 653);
  assert.equal(index.defaultAquiferId, '1906');
  for (const feature of snapshot.features) {
    assert.equal(feature.attributes.CLV_EDO, '19');
    assert.equal(feature.attributes.CLV_ACUI, feature.id);
  }
  for (const feature of geometry.features) assert.equal(feature.properties.name, records.get(feature.properties.id).name);
});

test('published balances match both the original DBF and official state table without rebuilding administrative extraction', () => {
  const table = new Map(snapshot.stateTableCrosscheck.rows.map(row => [row[0], row]));
  assert.deepEqual(snapshot.stateTableCrosscheck.columns, ['id', 'name', 'R', 'DNC', 'VEAS', 'DMA']);
  for (const { id, attributes } of snapshot.features) {
    const record = records.get(id);
    const expected = [attributes.RECARGA_TO, attributes.DESCARGA_N, attributes.VEAS,
      Number(attributes.DMA_POSITI) + Number(attributes.DMA_NEGATI)].map(Number);
    assert.deepEqual(numericFields.map(field => record[field]), expected, `${id}: original DBF values`);
    assert.deepEqual(numericFields.map(field => record[field]), table.get(id).slice(2).map(Number), `${id}: official table values`);
    assert.ok(Math.abs(record.rechargeHm3Year - record.naturalDischargeHm3Year - record.extractionHm3Year
      - record.availabilityHm3Year) <= 0.000001, `${id}: R − DNC − VEAS = DMA at published precision`);
  }
  assert.deepEqual(numericFields.map(field => records.get('1906')[field]), [143.7, 45.8, 110.285534, -12.385534]);
  assert.ok(records.get('1906').availabilityHm3Year < 0, 'Monterrey must retain the published negative availability');
});

test('annual units and source dates remain explicit, with study, publication and REPDA cutoff kept distinct', () => {
  assert.equal(index.unit, 'hm3/year');
  assert.equal(index.displayUnit, 'hm³/año');
  assert.equal(index.sourceDates.availabilityPublicationDate, '2023-11-09');
  assert.equal(index.sourceDates.geometryDatasetDate, '2023-11-09');
  assert.equal(index.sourceDates.geometryMetadataDate, '2025-07-14');
  assert.ok(Number.isFinite(Date.parse(index.retrievedAt)));
  assert.equal(index.retrievedAt, snapshot.retrievedAt);
  officialUrl(snapshot.sourceUrl);
  officialUrl(snapshot.stateTableCrosscheck.url);
  const sourceIds = new Set(index.sources.map(source => source.id));
  for (const record of index.records) {
    assert.equal(record.unit, 'hm3/year');
    assert.equal(record.publicationDate, '2023-11-09');
    assert.ok(sourceIds.has(record.sourceId));
    for (const field of numericFields) assert.ok(Number.isFinite(record[field]), `${record.id}: ${field}`);
    for (const field of numericFields.slice(0, 3)) assert.ok(record[field] >= 0, `${record.id}: ${field} is nonnegative`);
    for (const url of [record.sourceUrl, record.tableSourceUrl, record.publicationDateSourceUrl]) officialUrl(url);
    assert.ok(record.sourceUrl.endsWith(`/DR_${record.id}.pdf`));
    assert.equal(record.tableSourceUrl, snapshot.stateTableCrosscheck.url);
    assert.match(record.extractionBasis, /administrativo/);
    if (record.id === '1906') {
      assert.equal(record.reportYear, 2024);
      assert.equal(record.repdaCutoffDate, '2022-12-30');
    } else {
      assert.equal(record.reportYear, null, 'do not invent a study year from a dataset publication date');
      assert.equal(record.repdaCutoffDate, null, 'do not imply a per-study cutoff that was not verified');
    }
  }
});

test('official geometries have closed WGS84 rings in northeastern Mexico and locate Monterrey in aquifer 1906', () => {
  assert.equal(geometry.type, 'FeatureCollection');
  assert.equal(index.projection, 'EPSG:4326');
  assert.match(snapshot.sourceProjectionWkt, /GCS_WGS_1984/);
  assert.match(snapshot.sourceProjectionWkt, /UNIT\["Degree",/);
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const feature of geometry.features) {
    assert.equal(feature.type, 'Feature');
    for (const polygon of polygons(feature)) {
      assert.ok(polygon.length > 0);
      for (const ring of polygon) {
        assert.ok(ring.length >= 4);
        assert.deepEqual(ring[0], ring.at(-1), `${feature.properties.id}: closed ring`);
        for (const coordinate of ring) {
          assert.equal(coordinate.length, 2);
          const [lon, lat] = coordinate;
          assert.ok(Number.isFinite(lon) && Number.isFinite(lat));
          assert.ok(lon >= -103 && lon <= -97 && lat >= 22 && lat <= 29, `${feature.properties.id}: longitude/latitude in northeastern Mexico`);
          bounds[0] = Math.min(bounds[0], lon); bounds[1] = Math.min(bounds[1], lat);
          bounds[2] = Math.max(bounds[2], lon); bounds[3] = Math.max(bounds[3], lat);
        }
      }
    }
  }
  assert.deepEqual(geometry.bbox, bounds);
  assert.deepEqual(index.bbox, bounds);
  const monterrey = geometry.features.find(feature => feature.properties.id === '1906');
  assert.ok(containsPoint(monterrey, [-100.3161, 25.6866]), 'Monterrey center lies in the official 1906 boundary');
  assert.equal(containsPoint(monterrey, [-99, 29]), false);
});

test('GeoJSON export preserves all original boundary edges without smoothing or rounding coordinates', () => {
  const raw = new Map(snapshot.features.map(feature => [feature.id, feature]));
  for (const feature of geometry.features) {
    const original = raw.get(feature.properties.id);
    const exportedRings = polygons(feature).flat().map(ring => JSON.stringify(ringEdges(ring))).sort();
    const originalRings = original.ringsWgs84.map(ring => JSON.stringify(ringEdges(ring))).sort();
    assert.deepEqual(exportedRings, originalRings, `${feature.properties.id}: unchanged source boundaries`);
    assert.equal(feature.properties.sourceObjectId, Number(original.attributes.OBJECTID));
  }
});

test('committed source evidence and GeoJSON match the manifest SHA-256 hashes and independent geometry provenance', async () => {
  for (const artifact of [index.provenance.sourceSnapshot, index.provenance.geometryArtifact]) {
    assert.ok(artifact.path.startsWith('/data/groundwater/'));
    const bytes = await readFile(new URL(`../public${artifact.path}`, import.meta.url));
    assert.equal(bytes.length, artifact.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), artifact.sha256);
  }
  assert.equal(index.provenance.originalArchiveSha256, archiveSha256);
  assert.equal(snapshot.archiveSha256, archiveSha256);
  assert.equal(index.geometrySource.sha256, archiveSha256);
  assert.equal(index.geometrySource.url, snapshot.sourceUrl);
  assert.deepEqual(geometry.geometrySource, index.geometrySource);
  assert.deepEqual(geometry.sourceDates, index.sourceDates);
  assert.deepEqual(geometry.usageNotice, index.usageNotice);
  assert.equal(index.usageNotice.section, '8.2');
  assert.match(index.usageNotice.license, /No se atribuye una licencia abierta/);
  assert.equal(snapshot.members.length, 6);
  for (const member of snapshot.members) {
    assert.match(member.sha256, /^[a-f0-9]{64}$/);
    assert.ok(Number.isInteger(member.bytes) && member.bytes > 0);
  }
});
