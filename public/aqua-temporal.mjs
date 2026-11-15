import { timestamp, selectionEnd, labelDate, qualityLabel } from './aqua-data.mjs';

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
