const AREAS = new Set(['cerro-prieto', 'la-boca', 'el-cuchillo']);

function dateISO(value) {
  let date = value.trim();
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date);
  if (dmy) date = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw Error(`Invalid date: ${value}`);
  return date;
}

// RFC4180 fields, including quoted delimiters/newlines. No guessed numeric locale.
function csvRows(text, delimiter) {
  const rows = []; let row = [], field = '', quoted = false;
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (c === delimiter && !quoted) { row.push(field); field = ''; }
    else if (c === '\n' && !quoted) { row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (quoted) throw Error('Unclosed CSV quote');
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

export function normalizeStorageCsv(text, { areaId, sourceId, dateColumn, valueColumn, unit, delimiter = ',', decimal = '.', headerRow = 0, missingValues = ['', 'NA', 'N/A', 'S/D', 'ND', '-9999'] }) {
  if (!AREAS.has(areaId) || !sourceId) throw Error('A known reservoir and sourceId are required');
  const factor = { hm3: 1, Mm3: 1, m3: 1e-6 }[unit];
  if (!factor) throw Error('Storage unit must be explicitly hm3, Mm3 or m3');
  if (![',', ';', '\t'].includes(delimiter) || !['.', ','].includes(decimal)) throw Error('Invalid CSV dialect');
  const rows = csvRows(text, delimiter), header = rows[headerRow]?.map(x => x.trim());
  const di = header?.indexOf(dateColumn), vi = header?.indexOf(valueColumn);
  if (di === undefined || di < 0 || vi < 0) throw Error(`Missing configured CSV columns: ${dateColumn}, ${valueColumn}`);
  const result = new Map();
  for (const [index, row] of rows.entries()) {
    if (index <= headerRow || row.every(x => !x.trim())) continue;
    const date = dateISO(row[di] ?? '');
    const raw = (row[vi] ?? '').trim();
    let value = null;
    if (!missingValues.includes(raw)) {
      const normalized = decimal === ',' ? raw.replace(',', '.') : raw;
      if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) throw Error(`Invalid storage number at ${date}: ${raw}`);
      value = Number((Number(normalized) * factor).toPrecision(12));
      if (value < 0) throw Error(`Negative storage at ${date}`);
    }
    if (result.has(date) && result.get(date).value !== value) throw Error(`Conflicting duplicate date: ${date}`);
    result.set(date, { id: `${sourceId}-${areaId}-${date}`, areaId, variable: 'storage', date, value, unit: 'hm3', sourceId, quality: value === null ? 'unavailable' : 'observed', granularity: 'day', flags: value === null ? ['source_missing_value'] : [] });
  }
  return [...result.values()].sort((a, b) => a.date.localeCompare(b.date));
}

const WEATHER = {
  precipitation_sum: ['precipitation', 'mm', 'mm/day'],
  temperature_2m_mean: ['temperature', '°C', 'degC'],
  relative_humidity_2m_mean: ['relative_humidity', '%', '%'],
  et0_fao_evapotranspiration: ['et0', 'mm', 'mm/day'],
};

export function weatherObservations(data, areaId, sourceId) {
  if (!AREAS.has(areaId) || !sourceId || !Array.isArray(data.daily?.time)) throw Error('Invalid weather response');
  const result = [];
  for (const [key, [variable, expectedUnit, unit]] of Object.entries(WEATHER)) {
    if (data.daily_units?.[key] !== expectedUnit) throw Error(`Unexpected weather unit for ${key}: ${data.daily_units?.[key]}`);
    if (data.daily[key]?.length !== data.daily.time.length) throw Error(`Weather length mismatch: ${key}`);
    data.daily.time.forEach((day, i) => {
      const date = dateISO(day), value = data.daily[key][i];
      if (value !== null && !Number.isFinite(value)) throw Error(`Invalid weather value: ${key} ${date}`);
      if (value !== null && ((variable === 'relative_humidity' && (value < 0 || value > 100)) || (['precipitation', 'et0'].includes(variable) && value < 0))) throw Error(`Weather value outside physical bounds: ${key}`);
      result.push({ id: `${sourceId}-${variable}-${date}`, areaId, variable, date, value, unit, sourceId, quality: value === null ? 'unavailable' : 'estimated', granularity: 'day', flags: value === null ? ['reanalysis', 'source_missing_value'] : ['reanalysis', 'grid_cell_not_station'] });
    });
  }
  return result;
}
