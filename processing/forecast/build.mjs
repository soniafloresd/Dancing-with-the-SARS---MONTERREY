import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { storageDiagnostics, persistenceBacktest, FORECAST_AREAS } from '../../public/aqua-forecast.mjs';

const ROOT = new URL('../../', import.meta.url), OUTPUT = new URL('public/data/forecast/', ROOT);
const CACHE = new URL('cache/', import.meta.url);
const points = [[24.916111, -99.422222], [25.4325, -100.144444], [25.632778, -99.319167]];
const dailyFields = 'temperature_2m_mean,relative_humidity_2m_mean,precipitation_sum';
const generatedAt = new Date().toISOString(), snapshotDate = generatedAt.slice(0, 10);
const storageRaw = await readFile(new URL('public/data/hydrology/storage.json', ROOT), 'utf8');
const storage = JSON.parse(storageRaw);
await mkdir(OUTPUT, { recursive: true });
await mkdir(CACHE, { recursive: true });
const artifact = { schemaVersion: 1, generatedAt, snapshotDate, status: 'partial',
  sources: [], observations: [], layers: [], warnings: [],
  storageSha256: createHash('sha256').update(storageRaw).digest('hex'),
  storageAudit: storageDiagnostics(storage.observations), backtest: persistenceBacktest(storage.observations),
  model: { id: 'persistence-and-historical-change-v1', operationallyValidated: false,
    horizonsDays: [30, 60, 90], minimumHistoricalChanges: 6, empiricalPercentiles: [.25, .75],
    weatherUsedForStorage: false, formula: 'Persistence = latest observed storage; scenario = max(0, base + percentile(monthly changes before origin) * horizonDays / 30).',
    limitations: ['Monthly observation days and publication times are unknown.', 'No storage-to-rainfall calibration, operations model, capacity bound or drought probability.', 'Retrospective nominal-month diagnostics do not validate exact 30/60/90-day forecasts.'] } };

function requestUrl(base, extra) {
  const url = new URL(base);
  Object.entries({ latitude: points.map(x => x[0]).join(','), longitude: points.map(x => x[1]).join(','), daily: dailyFields, timezone: 'America/Mexico_City', ...extra }).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.href;
}
async function payload(url, name) {
  const cache = new URL(name, CACHE);
  try { return JSON.parse(await readFile(cache, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
  const raw = await response.text();
  if (Buffer.byteLength(raw) > 3_000_000) throw new Error('Weather response exceeds three-megabyte limit');
  const record = { retrievedAt: new Date().toISOString(), requestUrl: url, httpStatus: response.status,
    contentType: response.headers.get('content-type'), sha256: createHash('sha256').update(raw).digest('hex'), raw };
  await writeFile(cache, JSON.stringify(record));
  return record;
}
function validate(record) {
  const items = JSON.parse(record.raw);
  if (!Array.isArray(items) || items.length !== 3) throw new Error('Expected weather response for all three locations');
  return items.map((item, index) => {
    const d = item.daily;
    if (!d || !Array.isArray(d.time) || !d.time.length || item.daily_units?.precipitation_sum !== 'mm' || item.daily_units?.temperature_2m_mean !== '°C' || item.daily_units?.relative_humidity_2m_mean !== '%') throw new Error('Weather units or daily arrays invalid');
    const variables = ['precipitation_sum', 'temperature_2m_mean', 'relative_humidity_2m_mean'];
    if (!variables.every(key => Array.isArray(d[key]) && d[key].length === d.time.length)) throw new Error('Misaligned daily variables');
    const daily = d.time.map((date, i) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (i && date <= d.time[i - 1])) throw new Error('Weather dates must be sorted and unique');
      const precipitation = d.precipitation_sum[i], temperature = d.temperature_2m_mean[i], relativeHumidity = d.relative_humidity_2m_mean[i];
      if (![precipitation, temperature, relativeHumidity].every(value => value === null || Number.isFinite(value)) || (precipitation !== null && precipitation < 0) || (relativeHumidity !== null && (relativeHumidity < 0 || relativeHumidity > 100))) throw new Error('Invalid weather values');
      return { date, precipitation, temperature, relativeHumidity };
    });
    return { areaId: FORECAST_AREAS[index].id, requestedPoint: points[index], grid: { latitude: item.latitude, longitude: item.longitude, elevation: item.elevation }, timezone: item.timezone, daily };
  });
}
const average = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
function source(record, id, title, method, version) {
  return { id, title, provider: 'Open-Meteo / NOAA or Copernicus ECMWF as specified', url: record.requestUrl, retrievedAt: record.retrievedAt,
    license: 'CC BY 4.0; credit Open-Meteo and the underlying model provider', temporalResolution: 'day', units: 'mm/day; °C; %', version, sha256: record.sha256, method };
}
async function currentWeather() {
  const url = requestUrl('https://api.open-meteo.com/v1/forecast', { forecast_days: 16, models: 'gfs_seamless' });
  const record = await payload(url, `gfs-${snapshotDate}.json`);
  const areas = validate(record), id = `open-meteo-gfs-${snapshotDate}`;
  artifact.weather = { status: 'ready', sourceId: id, model: 'gfs_seamless', modelRunAt: null, retrievedAt: record.retrievedAt, areas,
    limitations: ['Retrieval time is not the unknown model initialization time.', 'Daily forecast at a point, not a rain gauge or basin average.', 'Only the returned dates are weather forecasts; never extrapolated to 90 days.'] };
  artifact.sources.push(source(record, id, 'Open-Meteo / NOAA GFS — pronóstico diario guardado', 'GFS seamless, daily provider aggregation in America/Mexico_City; model run time not supplied in this response.', 'gfs_seamless snapshot'));
  // Preserve the actual small API response, retrieval metadata and hash for audit.
  await writeFile(new URL('weather-response.json', OUTPUT), `${JSON.stringify(record)}\n`);
}
async function climateReference() {
  const url = requestUrl('https://archive-api.open-meteo.com/v1/archive', { start_date: '2015-01-01', end_date: '2024-12-31', models: 'era5' });
  const record = await payload(url, 'era5-2015-2024.json');
  const areas = validate(record), id = 'open-meteo-era5-2015-2024';
  artifact.climate = { status: 'ready', sourceId: id, period: '2015–2024', retrievedAt: record.retrievedAt, gridResolutionMeters: 25000,
    areas: areas.map(area => ({ areaId: area.areaId, grid: area.grid, months: Array.from({ length: 12 }, (_, i) => {
      const month = i + 1, samples = [];
      for (let year = 2015; year <= 2024; year++) {
        const prefix = `${year}-${String(month).padStart(2, '0')}`;
        const rows = area.daily.filter(row => row.date.startsWith(prefix));
        const expected = new Date(Date.UTC(year, month, 0)).getUTCDate();
        if (rows.length === expected && rows.every(row => [row.precipitation, row.temperature, row.relativeHumidity].every(Number.isFinite))) {
          samples.push({ precipitation: rows.reduce((sum, row) => sum + row.precipitation, 0), temperature: average(rows.map(row => row.temperature)), relativeHumidity: average(rows.map(row => row.relativeHumidity)) });
        }
      }
      return { month, completeYears: samples.length, precipitation: average(samples.map(row => row.precipitation)), temperature: average(samples.map(row => row.temperature)), relativeHumidity: average(samples.map(row => row.relativeHumidity)) };
    }) })), limitations: ['Ten-year reanalysis reference, not a 30-year climatological normal.', 'Point/grid estimates are not basin precipitation or station measurements.'] };
  artifact.sources.push(source(record, id, 'ERA5 / Open-Meteo — referencia de diez años, 2015–2024', 'Fixed ERA5 model; mean complete-year monthly precipitation totals and monthly means, using daily values. Incomplete months excluded.', 'ERA5 0.25°'));
}
const outcomes = await Promise.allSettled([currentWeather(), climateReference()]);
outcomes.forEach((result, i) => { if (result.status === 'rejected') artifact.warnings.push(`${i === 0 ? 'Weather forecast' : 'ERA5 reference'} unavailable: ${result.reason.message}`); });
artifact.status = artifact.weather && artifact.climate ? 'ready' : 'partial';
artifact.generatedAt = new Date().toISOString();
await writeFile(new URL('index.json', OUTPUT), `${JSON.stringify(artifact)}\n`);
console.log(JSON.stringify({ status: artifact.status, storageAudit: artifact.storageAudit,
  monthlyDiagnostics: artifact.backtest.monthly.map(({ pairs, ...score }) => score),
  exactDailyCounts: artifact.backtest.exactDaily.map(({ areaId, horizonDays, count }) => ({ areaId, horizonDays, count })),
  weatherDates: artifact.weather?.areas.map(area => [area.areaId, area.daily[0].date, area.daily.at(-1).date]),
  climateMonths: artifact.climate?.areas.map(area => [area.areaId, area.months.map(month => month.completeYears)]), warnings: artifact.warnings }));
