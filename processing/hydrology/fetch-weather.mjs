import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { weatherObservations } from './normalize.mjs';

const locations = [
  { id: 'cerro-prieto', latitude: 24.916111, longitude: -99.422222 },
  { id: 'la-boca', latitude: 25.4325, longitude: -100.144444 },
  { id: 'el-cuchillo', latitude: 25.632778, longitude: -99.319167 },
];
const windows = [['2022-06-01', '2022-08-31'], ['2024-06-01', '2024-07-31']];
const cacheDirectory = new URL('cache/', import.meta.url);
await mkdir(cacheDirectory, { recursive: true });
const artifact = { schemaVersion: 1, generatedAt: new Date().toISOString(), status: 'partial', sources: [], observations: [], layers: [], warnings: [
  'Cobertura temporal limitada a junio–agosto de 2022 y junio–julio de 2024; no es un histórico meteorológico completo.',
  'ERA5 es reanálisis de modelo en una celda de aproximadamente 25 km, no una medición de estación ni precipitación media de la cuenca.',
  'La precipitación acumulada y la evapotranspiración de referencia son totales del día local. ET₀ no mide evaporación directa del embalse.',
] };

for (const [start, end] of windows) {
  const url = new URL('https://archive-api.open-meteo.com/v1/archive');
  Object.entries({ latitude: locations.map(x => x.latitude).join(','), longitude: locations.map(x => x.longitude).join(','), start_date: start, end_date: end, daily: 'temperature_2m_mean,relative_humidity_2m_mean,precipitation_sum,et0_fao_evapotranspiration', timezone: 'America/Mexico_City', models: 'era5' }).forEach(([key, value]) => url.searchParams.set(key, value));
  const cached = new URL(`era5-${start}-${end}.json`, cacheDirectory);
  try {
    let raw, retrievedAt;
    try {
      const stored = JSON.parse(await readFile(cached, 'utf8')); raw = stored.raw; retrievedAt = stored.retrievedAt;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw Error(`Open-Meteo HTTP ${response.status}`);
      raw = await response.text(); retrievedAt = new Date().toISOString();
      await writeFile(cached, JSON.stringify({ retrievedAt, raw }));
    }
    const payload = JSON.parse(raw);
    if (!Array.isArray(payload) || payload.length !== locations.length) throw Error('Expected one weather response per reservoir');
    payload.forEach((data, i) => {
      const area = locations[i], sourceId = `open-meteo-era5-${area.id}-${start}-${end}`;
      artifact.sources.push({ id: sourceId, title: `ERA5 / Open-Meteo — ${area.id}, ${start} a ${end}`, provider: 'Copernicus Climate Change Service / ECMWF, distribución Open-Meteo', url: url.href, retrievedAt, license: 'CC BY 4.0; atribuir Open-Meteo y Copernicus/ECMWF', version: 'ERA5; snapshot del momento de consulta', spatialCoverage: `Celda ERA5 en ${data.latitude}, ${data.longitude}; punto solicitado ${area.latitude}, ${area.longitude}`, temporalResolution: 'day', units: 'mm/day; degC; %', resolutionMeters: 25000, sha256: createHash('sha256').update(raw).digest('hex'), method: 'ERA5 fijo para evitar mezcla de modelos; agregaciones diarias del proveedor en America/Mexico_City.', grid: { latitude: data.latitude, longitude: data.longitude, elevation: data.elevation }, timezone: data.timezone, periodStart: start, periodEnd: end });
      artifact.observations.push(...weatherObservations(data, area.id, sourceId));
    });
    console.log(`ERA5 ${start}–${end}: ${payload.length} reservoirs`);
  } catch (error) {
    artifact.warnings.push(`No se pudo obtener ${start} a ${end}: ${error.message}`);
    console.error(error.message);
  }
}
artifact.observations.sort((a, b) => a.date.localeCompare(b.date) || a.areaId.localeCompare(b.areaId) || a.variable.localeCompare(b.variable));
if (!artifact.observations.length) { console.error('No weather observations; existing artifact preserved.'); process.exitCode = 1; }
else {
  const destination = new URL('../../public/data/hydrology/weather.json', import.meta.url);
  await mkdir(new URL('.', destination), { recursive: true });
  await writeFile(destination, `${JSON.stringify(artifact)}\n`);
  console.log(`weather.json: ${artifact.observations.length} observations, ${artifact.sources.length} sources`);
}
