// A POWER point request selects a regional MERRA-2 grid cell. The radar day
// is deliberately excluded, since the acquisition is just after UTC midnight.
const endpoint = 'https://power.larc.nasa.gov/api/temporal/daily/point';
const snapshot = '/data/nasa/precipitation-la-boca-2022.json';
const point = [-100.144444, 25.4325]; // src/config.mjs, longitude first
const compact = (date) => date.replaceAll('-', '');

function windowFor(radarDate) {
  const date = radarDate.slice(0, 10);
  if (!['2022-01-09', '2022-07-20', '2022-11-17'].includes(date)) {
    throw new RangeError('Unsupported La Boca radar date');
  }
  const dates = Array.from({ length: 30 }, (_, i) =>
    new Date(Date.parse(date) - (30 - i) * 86400000).toISOString().slice(0, 10),
  );
  const start = dates[0],
    end = dates.at(-1);
  const params = new URLSearchParams({
    parameters: 'PRECTOTCORR',
    community: 'AG',
    longitude: point[0].toFixed(6),
    latitude: point[1].toFixed(6),
    start: compact(start),
    end: compact(end),
    format: 'JSON',
    'time-standard': 'UTC',
  });
  return { date, dates, start, end, url: endpoint + '?' + params };
}

function summarize({ date, dates, start, end, url }, record) {
  const { header, geometry, parameters, properties } = record?.response ?? {};
  const values = properties?.parameter?.PRECTOTCORR;
  // POWER rounds requested coordinates to three decimal places in its JSON.
  if (
    record?.url !== url ||
    !Number.isFinite(Date.parse(record.fetchedAt)) ||
    header?.time_standard !== 'UTC' ||
    header.start !== compact(start) ||
    header.end !== compact(end) ||
    header.sources?.length !== 1 ||
    header.sources[0] !== 'MERRA2' ||
    !Number.isFinite(header.fill_value) ||
    geometry?.type !== 'Point' ||
    !point.every(
      (v, i) => Number.isFinite(geometry.coordinates?.[i]) && Math.abs(v - geometry.coordinates[i]) <= 0.000501,
    ) ||
    parameters?.PRECTOTCORR?.units !== 'mm/day' ||
    !values ||
    Object.keys(values).length !== 30
  ) {
    throw Error('Inconsistent POWER record');
  }
  const days = dates.map((day) => {
    const mm = values[compact(day)];
    if (!Number.isFinite(mm) || mm < 0 || mm === header.fill_value) throw Error('Invalid precipitation on ' + day);
    return { date: day, mm };
  });
  // Each daily mean mm/day spans one complete UTC day.
  const totalMm = Number(days.reduce((sum, row) => sum + row.mm, 0).toFixed(2));
  return {
    areaId: 'la-boca',
    date,
    start,
    end,
    days,
    totalMm,
    url,
    fetchedAt: record.fetchedAt,
    provider: 'NASA POWER',
    dataset: 'MERRA-2',
    parameter: 'PRECTOTCORR',
    apiVersion: header.api?.version,
    quality: 'modeled_reanalysis',
    timeStandard: 'UTC',
    gridDegrees: { latitude: 0.5, longitude: 0.625 },
    referencePoint: { longitude: point[0], latitude: point[1] },
    warning: null,
  };
}

export async function fetchPrecipitationRecord(radarDate, fetchImpl = fetch) {
  const query = windowFor(radarDate);
  const response = await fetchImpl(query.url, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (!response.ok) throw Error('POWER HTTP ' + response.status);
  const record = { url: query.url, fetchedAt: new Date().toISOString(), response: await response.json() };
  return { record, result: summarize(query, record) };
}

export async function getPrecipitation(radarDate, { refresh = false, fetchImpl = fetch } = {}) {
  const query = windowFor(radarDate);
  if (refresh) {
    try {
      const { result } = await fetchPrecipitationRecord(radarDate, fetchImpl);
      return { ...result, source: 'live' };
    } catch {
      // Never blend a partial refresh with the archived series.
    }
  }
  const response = await fetchImpl(snapshot, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw Error('POWER snapshot unavailable');
  const records = await response.json();
  return {
    ...summarize(query, records[query.date]),
    source: 'snapshot',
    warning: refresh ? 'power-unavailable' : null,
  };
}
