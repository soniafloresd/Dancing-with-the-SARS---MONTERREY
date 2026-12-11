import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { evidenceCSV, evidenceJSON, loadEvidence } from '../public/aqua-evidence.mjs';

const asset = url => readFile(new URL(`../public${url}`, import.meta.url), 'utf8');
const sar = JSON.parse(await asset('/data/sar/index.json'));
const storage = JSON.parse(await asset('/data/hydrology/storage.json'));
const request = {
  sar, storage, areaId: 'la-boca', date: '2022-07-20',
  fetchImpl: async url => new Response(await asset(url)),
};

test('La Boca retains exact radar instants and separate official periods, even when compared', async () => {
  const options = { ...request, beforeDate: '2022-01-09' };
  const report = await loadEvidence(options);
  const { current, before } = report;
  assert.equal(before.radar.date, '2022-01-09T00:42:22.434662Z');
  assert.equal(before.storage.date, '2022-01-09');
  assert.equal(before.storageRelation, 'same_day');
  assert.equal(before.storage.value, 13.81);
  assert.equal(current.radar.date, '2022-07-20T00:42:27.809937Z');
  assert.equal(current.radar.value, 0.7454);
  assert.equal(current.metadata.algorithm.retainedPixelCount, 7454);
  assert.equal(current.metadata.validation.heldOut, false);
  assert.equal(current.storage.date, '2022-06');
  assert.equal(current.storageRelation, 'monthly_period');
  assert.equal(current.storage.value, 3.2);
  assert.equal(current.storageSource.evidence.printedPage, 152);
  assert.equal(evidenceJSON(report), evidenceJSON(await loadEvidence(options)));
  assert.deepEqual(JSON.parse(evidenceJSON(report)), report);
  const [header, jan, janStorage, jul, junStorage] = evidenceCSV(report).trimEnd().split('\r\n');
  for (const row of [jan, janStorage, jul, junStorage]) assert.equal(row.split(',').length, header.split(',').length);
  assert.match(jan, /^before,la-boca,.*surface_water_area,.*Z,instant,2\.3294,km2,/);
  assert.match(janStorage, /,storage,2022-01-09,day,13\.81,hm3,/);
  assert.match(jul, /^current,la-boca,.*surface_water_area,.*Z,instant,0\.7454,km2,/);
  assert.match(junStorage, /,storage,2022-06,month,3\.2,hm3,/);
});

test('rejected masks stay null even when the classifier returned a diagnostic candidate area', async () => {
  const report = await loadEvidence({ ...request, areaId: 'cerro-prieto' });
  assert.ok(report.current.metadata.candidateAreaKm2 > 0);
  assert.equal(JSON.parse(evidenceJSON(report)).current.radar.value, null);
  assert.match(evidenceCSV(report), /,instant,,km2,failed_quality,/);
  assert.doesNotMatch(evidenceCSV(report), /,3\.8671,/);
});

test('no synthetic volume for early scenes, estimates keep their quality flag', async () => {
  const report = await loadEvidence({ ...request, date: '2022-11-17', beforeDate: '2015-11-18' });
  assert.equal(report.before.storage, null);
  assert.equal(report.before.storageSource, null);
  assert.equal(report.before.storageRelation, 'unavailable');
  assert.equal(report.current.storage.quality, 'estimated');
  assert.match(evidenceCSV(report), /,storage,2022-09,month,27\.8,hm3,estimated,/);
  assert.equal(evidenceCSV(report).trimEnd().split('\r\n').length, 4);
});

test('missing dates, later comparisons, failed fetches and mismatched sidecars prevent export', async () => {
  for (const date of ['2022-07', '2022-07-19', '', undefined]) {
    await assert.rejects(loadEvidence({ ...request, date }), /Missing Sentinel/);
  }
  await assert.rejects(loadEvidence({ ...request, beforeDate: '2022-11-17' }), /earlier/);
  await assert.rejects(loadEvidence({ ...request, fetchImpl: () => new Response('', { status: 503 }) }), /503/);
  const { metadata } = (await loadEvidence(request)).current;
  const loadWith = changed => loadEvidence({ ...request, fetchImpl: () => Response.json(changed) });
  await assert.rejects(loadWith({ ...metadata, observationId: 'wrong' }), /provenance/);
  await assert.rejects(loadWith({ ...metadata, sourceProductId: 'wrong' }), /provenance/);
  await assert.rejects(loadWith({ ...metadata, algorithm: { ...metadata.algorithm, retainedPixelCount: 999 } }), /area/);
});

test('every archived Sentinel-1 record joins its product, exact grid, and classifier revision', async () => {
  const classifier = await readFile(new URL('../processing/sar/water.py', import.meta.url), 'utf8');
  const sha = createHash('sha256').update(classifier.replaceAll('\r\n', '\n')).digest('hex');
  for (const row of sar.observations) {
    const { current, before } = await loadEvidence({ ...request, areaId: row.areaId, date: row.date });
    assert.equal(before, null);
    assert.equal(current.radar.id, row.id);
    assert.equal(current.metadata.codeSha256, sha);
    assert.equal(current.source.id, 'pc-' + current.metadata.sourceProductId);
    assert.equal(current.metadata.spatial.pixelSpacingMeters, current.source.pixelSpacingMeters);
    assert.deepEqual(current.metadata.spatial.nativeResolutionMeters, current.source.resolutionMeters);
    if (current.storage) assert.equal(current.storage.areaId, row.areaId);
  }
});

test('2022 true-colour layers match the original optical cross-checks and cover the complete SAR windows', async () => {
  const optical = JSON.parse(await asset('/data/optical/index.json'));
  assert.equal(optical.crs, 'EPSG:4326');
  assert.deepEqual(optical.layers.map(o => o.radarDay), ['2022-01-09', '2022-07-20', '2022-11-17']);
  for (const layer of optical.layers) {
    const reference = JSON.parse(await asset(layer.reference));
    assert.equal(layer.sourceUrl, reference.sourceUrl);
    assert.equal(layer.date, reference.acquiredAt);
    assert.equal(layer.sclUrl, reference.unsignedAssetUrl);
    assert.equal(layer.partlyCloudy, layer.radarDay === '2022-11-17');
    const { current } = await loadEvidence({ ...request, optical, date: layer.radarDay });
    assert.deepEqual(current.optical, layer);
    const [[south, west], [north, east]] = layer.bounds;
    const [[s, w], [n, e]] = current.radar.assets.bounds;
    assert.ok(south < s && west < w && n < north && e < east);
    const bytes = await readFile(new URL(`../public${layer.url}`, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), layer.sha256);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  }
  const { current } = await loadEvidence({ ...request, optical, areaId: 'cerro-prieto' });
  assert.equal(current.optical, null);
  optical.layers[1].date = '2022-07-20';
  await assert.rejects(loadEvidence({ ...request, optical }), /optical/);
});
