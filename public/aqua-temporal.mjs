import { timestamp, selectionEnd, labelDate, qualityLabel, latestAt, latestLayerAt } from './aqua-data.mjs';

// A radar acquisition can be retained within the selected calendar year only.
// An empty year must never inherit a water mask or acquisition from another year.
// GHSL epochs and official storage keep their own, independent selection rules.
export function radarAt(observations, areaId, date) {
  const row = latestAt(observations, areaId, 'surface_water_area', date);
  return row?.date.slice(0, 4) === date.slice(0, 4) ? row : null;
}
export function radarLayerAt(layers, areaId, date) {
  const row = latestLayerAt(layers, areaId, date);
  return row?.date.slice(0, 4) === date.slice(0, 4) ? row : null;
}
export function radarAbsenceMessage(rows, areaId, date) {
  const hasYear = rows.some(row => row.areaId === areaId && row.date?.startsWith(date.slice(0, 4)));
  return hasYear ? 'No tenemos una observación radar anterior a esta fecha en este año.' : 'No tenemos una observación radar para este año.';
}

export const FIRST_YEAR = 1975;
export const todayUTC = () => new Date().toISOString().slice(0, 10);
export function calendarYears(today = todayUTC()) {
  return Array.from({ length: Number(today.slice(0, 4)) - FIRST_YEAR + 1 }, (_, i) => String(FIRST_YEAR + i));
}
export function calendarMonths(year, today = todayUTC()) {
  const count = Number(year) === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) : 12;
  return Array.from({ length: count }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
}
export function effectiveDate(requested, today = todayUTC()) {
  return selectionEnd(requested) > selectionEnd(today) ? today : requested;
}
export function availableDays(rows, year) {
  return [...new Set(rows.filter(row => row.date?.startsWith(String(year)) && row.date.length >= 10).map(row => row.date.slice(0, 10)))].sort();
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
