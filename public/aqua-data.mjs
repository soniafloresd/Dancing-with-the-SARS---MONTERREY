// Dates retain their published precision. Interval endpoints order records only.
export const AREA_IDS = ['cerro-prieto', 'la-boca', 'el-cuchillo'];
export const COLORS = { 'cerro-prieto': '#52d6ed', 'la-boca': '#66e5ac', 'el-cuchillo': '#a7afff', combined: '#f4d28d' };
export function timestamp(record) {
  const value = typeof record === 'string' ? record : record.periodEnd ?? record.date;
  if (/^\d{4}$/.test(value)) return Date.UTC(Number(value), 11, 31);
  if (/^\d{4}-\d{2}$/.test(value)) return Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)), 0);
  return Date.parse(value);
}
export function labelDate(value) {
  if (!value) return 'Sin observación';
  if (/^\d{4}$/.test(value)) return value;
  const month = /^\d{4}-\d{2}$/.test(value);
  const date = new Date(month ? `${value}-01T12:00:00Z` : value);
  if (!Number.isFinite(date.getTime())) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-MX', { ...(month ? {} : { day: 'numeric' }), month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}
export function number(value, digits = 1) {
  return Number.isFinite(value) ? new Intl.NumberFormat('es-MX', { maximumFractionDigits: digits }).format(value) : '—';
}
export function selectionEnd(date) {
  return timestamp(date) + (/^\d{4}(-\d{2}){0,2}$/.test(date) ? 86_400_000 - 1 : 0);
}
export function latestAt(observations, areaId, variable, date) {
  // A day selected from an official table includes that calendar day's acquisitions.
  // Exact satellite timestamps retain their original time; no acquisition is redated.
  const end = selectionEnd(date);
  return observations.filter(o => o.areaId === areaId && o.variable === variable && timestamp(o) <= end)
    .sort((a, b) => timestamp(b) - timestamp(a))[0] ?? null;
}
export function latestLayerAt(layers, areaId, date) {
  return layers.filter(layer => layer.areaId === areaId && timestamp(layer) <= selectionEnd(date))
    .sort((a, b) => timestamp(b) - timestamp(a))[0] ?? null;
}
export function combinedStorage(observations) {
  const groups = new Map();
  for (const o of observations.filter(o => o.variable === 'storage' && o.unit === 'hm3' && AREA_IDS.includes(o.areaId))) {
    const key = `${o.date}|${o.granularity ?? 'day'}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  }
  return [...groups.values()].map(group => {
    const members = AREA_IDS.map(id => group.filter(o => o.areaId === id));
    const complete = members.every(rows => rows.length === 1 && Number.isFinite(rows[0].value) && !['failed_quality', 'unavailable'].includes(rows[0].quality));
    const first = group[0];
    return { id: `combined-${first.date}`, areaId: 'combined', variable: 'storage', date: first.date,
      granularity: first.granularity, periodStart: first.periodStart, periodEnd: first.periodEnd,
      value: complete ? members.reduce((sum, rows) => sum + rows[0].value, 0) : null,
      unit: 'hm3', sourceIds: [...new Set(group.map(o => o.sourceId))],
      quality: !complete ? 'unavailable' : group.some(o => o.quality === 'estimated') ? 'estimated' : 'observed',
      flags: complete ? ['sum_of_three_same_period'] : ['incomplete_or_conflicting_records'] };
  }).sort((a, b) => timestamp(a) - timestamp(b));
}
export function timelineDates(sar, storage, urban, nisar = { layers: [] }) {
  // Exact SAR acquisitions stay distinct from monthly/yearly reporting intervals.
  const rows = [...sar.observations, ...storage.observations, ...urban.observations, ...nisar.layers]
    .filter(o => Number.isFinite(timestamp(o)));
  return [...new Set(rows.map(o => o.date))].sort((a, b) => timestamp(a) - timestamp(b) || a.localeCompare(b));
}
export const qualityLabel = value => ({ observed: 'Registro publicado', estimated: 'Estimación oficial',
  processed_unvalidated: 'Resultado experimental', validated: 'Validado', failed_quality: 'No supera control de calidad',
  unavailable: 'No disponible' }[value] ?? value ?? 'Sin evaluar');
export function safeUrl(value) {
  if (typeof value !== 'string') return null;
  try { const url = new URL(value, 'https://aqua.invalid'); return ['http:', 'https:'].includes(url.protocol) ? value : null; }
  catch { return null; }
}
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}
