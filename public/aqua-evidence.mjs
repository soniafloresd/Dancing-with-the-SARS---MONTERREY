import { latestAt, timestamp } from './aqua-data.mjs';
import { radarAt } from './aqua-temporal.mjs';

// Do not substitute a nearby acquisition or a different reservoir when exporting.
function resolveRadar(sar, areaId, date) {
  const row = date && radarAt(sar.observations, areaId, date);
  if (!row || row.unit !== 'km2' || row.assets?.metadata !== `/data/sar/${row.id}/metadata.json`) {
    throw new Error('Missing Sentinel-1 observation or metadata path');
  }
  return row;
}

function sourceFor(dataset, row) {
  const source = dataset.sources.find(item => item.id === row.sourceId);
  if (!source?.url) throw new Error(`Source missing for ${row.id}`);
  return source;
}

function verifyMetadata(radar, source, metadata) {
  const { spatial, algorithm, sourceProperties } = metadata;
  if (metadata.observationId !== radar.id || sourceProperties?.datetime !== radar.date ||
      metadata.sourceItemUrl !== source.url || source.id !== `pc-${metadata.sourceProductId}` ||
      metadata.quality !== radar.quality || metadata.coverageFraction !== radar.coverageFraction ||
      metadata.waterAreaKm2 !== radar.value || !algorithm?.algorithm || spatial?.crs !== 'EPSG:32614') {
    throw new Error(`Inconsistent provenance for ${radar.id}`);
  }
  // Rejected masks can still have a diagnostic candidateAreaKm2. Only the public
  // waterAreaKm2 field represents a reportable measurement, including null.
  const failed = algorithm.failed || metadata.coverageFraction < 0.95;
  if (failed) {
    if (radar.quality !== 'failed_quality' || radar.value !== null) throw new Error('Rejected area is not null');
    return;
  }
  const [a, b, , d, e] = spatial.transform;
  const area = algorithm.retainedPixelCount * Math.abs(a * e - b * d) / 1e6;
  if (radar.quality !== 'processed_unvalidated' || !Number.isFinite(radar.value) ||
      !Number.isSafeInteger(algorithm.retainedPixelCount) || algorithm.retainedPixelCount < 0 ||
      Number(area.toFixed(6)) !== radar.value) throw new Error(`Inconsistent area for ${radar.id}`);
}

export async function loadEvidence({ sar, storage, optical, areaId, date, beforeDate, signal, fetchImpl = fetch }) {
  const selected = resolveRadar(sar, areaId, date);
  const previous = beforeDate ? resolveRadar(sar, areaId, beforeDate) : null;
  if (previous && timestamp(previous) >= timestamp(selected)) throw new Error('Comparison must be earlier');

  async function loadEntry(radar) {
    const source = sourceFor(sar, radar);
    const response = await fetchImpl(radar.assets.metadata, { signal });
    if (!response.ok) throw new Error(`Metadata HTTP ${response.status}`);
    const metadata = await response.json();
    verifyMetadata(radar, source, metadata);
    // Reuse the dashboard cutoff. Monthly periods sort by their end, without
    // attributing a reading to a specific day or implying time synchronization.
    const record = latestAt(storage.observations, areaId, 'storage', radar.date);
    if (record && record.unit !== 'hm3') throw new Error('Invalid storage unit');
    const storageRelation = !record ? 'unavailable' : record.granularity === 'month' ? 'monthly_period'
      : record.date === radar.date.slice(0, 10) ? 'same_day' : 'earlier_day';
    const context = optical?.layers?.find(layer => layer.areaId === areaId && layer.radarDay === radar.date.slice(0, 10));
    if (context && !metadata.validation.referenceObservations.some(ref =>
      ref.id === context.sourceProductId && ref.date === context.date && ref.url === context.sourceUrl)) {
      throw new Error(`Inconsistent optical context for ${radar.id}`);
    }
    return {
      radar, source, metadata, storage: record, storageRelation,
      storageSource: record ? sourceFor(storage, record) : null,
      optical: context ?? null,
    };
  }

  const [current, before] = await Promise.all([loadEntry(selected), previous && loadEntry(previous)]);
  return {
    schemaVersion: 1, areaId, current, before,
    inputs: {
      sar: { path: '/data/sar/index.json', generatedAt: sar.generatedAt },
      storage: { path: '/data/hydrology/storage.json', generatedAt: storage.generatedAt },
      aoi: `/data/sar/aoi/${areaId}.geojson`,
      classifier: 'processing/sar/water.py',
      polarization: 'VV',
    },
  };
}

export const evidenceJSON = report => JSON.stringify(report, null, 2) + '\n';

function csvField(value) {
  if (value == null) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// A row describes one observation. Keep the storage period in its own row,
// including official estimates, so it cannot inherit a satellite timestamp.
export function evidenceCSV(report) {
  const rows = [[
    'selection', 'area_id', 'observation_id', 'variable', 'date', 'granularity', 'value', 'unit', 'quality',
    'source_id', 'source_url', 'flags', 'storage_relation', 'product_id', 'algorithm', 'threshold_db',
    'coverage_fraction', 'metadata_path',
  ]];
  for (const selection of ['before', 'current']) {
    const entry = report[selection];
    if (!entry) continue;
    const { radar, metadata, storage, source, storageSource, storageRelation } = entry;
    const fields = (row, origin) => [
      selection, row.areaId, row.id, row.variable, row.date, row.granularity ?? 'instant',
      row.value, row.unit, row.quality, row.sourceId, origin.url, row.flags?.join('|'), storageRelation,
    ];
    rows.push([...fields(radar, source), metadata.sourceProductId, metadata.algorithm.algorithm,
      metadata.algorithm.thresholdDb, radar.coverageFraction, radar.assets.metadata]);
    if (storage) rows.push([...fields(storage, storageSource), '', '', '', '', '']);
  }
  return rows.map(row => row.map(csvField).join(',')).join('\r\n') + '\r\n';
}
