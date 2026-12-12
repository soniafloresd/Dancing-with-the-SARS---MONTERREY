import { timestamp, selectionEnd, labelDate, qualityLabel, safeUrl } from './aqua-data.mjs';

// Maps display acquisitions only at their published date. Daily callers can
// address a real UTC acquisition day; arbitrary years/months never inherit it.
const matchesAcquisition = (published, requested) => published === requested || (/^\d{4}-\d{2}-\d{2}$/.test(requested) && published.slice(0,10) === requested);
export function radarAt(observations, areaId, date) {
  return observations.find(row => row.areaId === areaId && row.variable === 'surface_water_area' && matchesAcquisition(row.date,date)) ?? null;
}
export function radarLayerAt(layers, areaId, date) {
  return layers.find(row => row.areaId === areaId && matchesAcquisition(row.date,date)) ?? null;
}
export function radarAbsenceMessage(rows, areaId, date) {
  const hasYear = rows.some(row => row.areaId === areaId && row.date?.startsWith(date.slice(0, 4)));
  return hasYear ? 'No tenemos una observación radar para esta fecha.' : 'No tenemos una observación radar para este año.';
}

export const todayUTC = () => new Date().toISOString().slice(0, 10);
export function observationCatalog({mode, areaId, sar, nisar, urban, storage}) {
  let rows;
  if (mode === 'radar') rows = (sar?.observations ?? []).filter(row => row.areaId === areaId && row.variable === 'surface_water_area' && safeUrl(row.assets?.radarImage));
  else if (mode === 'nisar') rows = (nisar?.layers ?? []).filter(row => row.areaId === areaId && safeUrl(row.url));
  else if (mode === 'urban') rows = (urban?.observations ?? []).filter(row => row.areaId === 'monterrey' && row.variable === 'built_up_area' && Number.isFinite(row.value) && (urban.layers ?? []).some(layer => layer.date === row.date && (layer.role === 'built_up_surface' || layer.id?.startsWith('ghsl-built-')) && safeUrl(layer.url)));
  else if (mode === 'storage') rows = (storage?.observations ?? []).filter(row => row.areaId === areaId && row.variable === 'storage' && Number.isFinite(row.value) && ['observed','estimated'].includes(row.quality));
  else rows = [];
  rows = rows.filter(row => Number.isFinite(timestamp(row))).sort((a,b)=>timestamp(a)-timestamp(b));
  const dates = [...new Set(rows.map(row=>row.date))];
  return {rows,dates,years:[...new Set(dates.map(date=>date.slice(0,4)))]};
}
export function availableSelection(dates, preferred) {
  if (dates.includes(preferred)) return preferred;
  // Two reservoirs can be scanned seconds apart on the same UTC pass.
  const day = preferred?.slice(0,10);
  const sameDay = dates.find(date => matchesAcquisition(date, day));
  if (sameDay) return sameDay;
  // Layer changes may retain an available epoch/year, never invent a new date.
  const inYear = dates.filter(date=>date.slice(0,4) === preferred?.slice(0,4));
  return inYear.at(-1) ?? dates.at(-1) ?? '';
}
export function effectiveDate(requested, today = todayUTC()) {
  return selectionEnd(requested) > selectionEnd(today) ? today : requested;
}
export function coverageState(row, requested, today = todayUTC()) {
  if (!row) return { status: 'unavailable', label: 'Sin observación anterior', date: null, ageDays: null };
  const requestedEnd = selectionEnd(effectiveDate(requested, today));
  if (timestamp(row) > requestedEnd) return { status: 'unavailable', label: 'Sin observación anterior', date: null, ageDays: null };
  const samePeriod = row.date.startsWith(requested) || requested.startsWith(row.date);
  const rejected = row.quality === 'failed_quality' || row.quality === 'unavailable';
  const status = rejected ? 'rejected' : samePeriod ? 'in_period' : 'held';
  const ageDays = Math.max(0, Math.floor((requestedEnd - timestamp(row)) / 86400000));
  const label = rejected ? 'Clasificación rechazada; no es agua cero' : samePeriod ? 'Disponible en el período solicitado' : 'Última observación anterior; no hay una nueva para esta fecha';
  return { status, label, date: row.date, ageDays, quality: qualityLabel(row.quality), dateLabel: labelDate(row.date) };
}
