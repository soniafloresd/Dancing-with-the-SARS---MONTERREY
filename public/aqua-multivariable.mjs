import { labelDate, number, timestamp, escapeHtml as e, safeUrl } from './aqua-data.mjs';
import { VARIABLES, PRESETS, MAX_SERIES, variableRows, normalizeRows, correlationPairs, timeSeriesSegments, observedTimeDomain, sharedTimeCoverage, usableObservation } from './aqua-multivariable-data.mjs';

const DAY = 86400000;
const usable = usableObservation;
let instances = 0;

// One plot, one scale: original-unit mode deliberately filters incompatible units.
// Calendar controls and real data points notify the shared timeline; setDate never echoes.
export function createMultivariableChart(container, { storage, weather, urban, reservoirs, selectedDate = '2022', onSelectDate = () => {} }) {
  const id = `multi-${++instances}`, win = container.ownerDocument.defaultView;
  let date = selectedDate, area = reservoirs.some(row => row.id === 'la-boca') ? 'la-boca' : reservoirs[0]?.id ?? 'la-boca';
  let mode = 'normalized', scope = 'year', preset = 'water', unit = 'hm³', destroyed = false, lastWidth = 0;
  let customStart = '', customEnd = '';
  const selected = new Set(PRESETS.water.variables), muted = new Set(), cache = new Map();
  const datasets = { storage, weather, urban };
  const sources = new Map([...storage.sources, ...weather.sources, ...urban.sources].map(source => [source.id, source]));
  const allRows = key => {
    const cacheKey = `${area}:${key}`;
    if (!cache.has(cacheKey)) cache.set(cacheKey, variableRows(datasets, area, key).sort((a, b) => timestamp(a) - timestamp(b)));
    return cache.get(cacheKey);
  };
  const rowsFor = key => allRows(key).filter(row => scope === 'archive' || (scope === 'custom'
    ? timestamp(row) >= Date.parse(customStart) && timestamp(row) <= Date.parse(customEnd) + DAY - 1
    : row.date.startsWith(date.slice(0, 4))));
  const areaName = () => reservoirs.find(row => row.id === area)?.name ?? 'Las tres presas';
  const sourceLinks = row => [...new Set(row.sourceIds ?? [row.sourceId])].filter(Boolean).map(sourceId => {
    const source = sources.get(sourceId), url = safeUrl(source?.url);
    return url ? `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(source.title ?? source.provider ?? sourceId)} ↗</a>` : '';
  }).join(' · ');

  container.innerHTML = `<section class="multi-module" aria-labelledby="${id}-title">
    <header class="multi-heading"><div><p class="aq-chart-eyebrow">COMPARAR VARIABLES</p><h3 id="${id}-title">El agua en contexto</h3></div><span class="multi-scale-badge">Una gráfica · hasta 4 series</span></header>
    <p class="multi-intro">Empieza con agua y lluvia. Activa otras variables para explorar sus relaciones.</p>
    <div class="multi-presets" role="group" aria-label="Comparaciones sugeridas">${Object.entries(PRESETS).map(([key, value]) => `<button type="button" data-multi-preset="${key}" aria-pressed="${key === preset}">${e(value.name)}</button>`).join('')}</div>
    <div class="multi-controls">
      <label>Presa o conjunto<select data-multi="area">${reservoirs.map(row => `<option value="${e(row.id)}">${e(row.name)}</option>`).join('')}<option value="combined">Las tres presas</option></select></label>
      <label>Período<select data-multi="period"><option value="year">Año de la fecha global</option><option value="2022">2022 · crisis del agua</option><option value="2024">2024 · Alberto</option><option value="archive">Archivo disponible</option><option value="custom">Fechas elegidas</option></select></label>
      <label>Escala<select data-multi="mode"><option value="normalized">Comparar · índice 0–100</option><option value="raw">Unidades originales</option><optgroup label="Análisis avanzado"><option value="correlation">Correlación · dos variables</option></optgroup></select></label>
      <label class="multi-unit-control" hidden>Unidad del eje<select data-multi="unit"></select></label>
    </div>
    <details class="multi-date-picker"><summary>Explorar otras fechas</summary><div class="multi-date-fields"><label>Desde<input type="date" data-multi="start"></label><label>Hasta<input type="date" data-multi="end"></label><button type="button" data-multi-apply>Aplicar fechas</button></div><p>El eje se ajusta a los registros disponibles dentro del período. Las fechas vacías no crean datos.</p></details>
    <details class="multi-variable-picker"><summary>Elegir variables <span class="multi-selection-count"></span></summary>
      <fieldset class="multi-variables"><legend class="sr-only">Hasta cuatro variables</legend>${Object.entries(VARIABLES).map(([key, value]) => `<label><input type="checkbox" value="${key}" ${selected.has(key) ? 'checked' : ''}><span class="multi-variable-name">${e(value.name)}</span><small data-multi-availability="${key}"></small></label>`).join('')}</fieldset>
      <p class="multi-unavailable">Índice oficial de sequía, humedad del suelo e industria: sin serie verificada incorporada.</p>
    </details>
    <p class="multi-selection-status" role="status" aria-live="polite"></p>
    <div class="multi-legend" role="group" aria-label="Mostrar u ocultar series"></div>
    <div class="multi-context"></div><p class="multi-unit-note"></p><p class="multi-coverage-note" role="status" hidden></p><p class="multi-observed-range"></p>
    <div class="multi-plot"></div>
    <div class="multi-inspector" aria-live="polite">Selecciona o enfoca un punto para ver su valor original y fuente.</div>
    <p class="multi-explanation"></p>
    <details class="multi-provenance"><summary>Método, fuentes y cobertura</summary><div></div></details>
    <details class="multi-table"><summary>Ver los datos de esta gráfica</summary><div></div></details>
  </section>`;
  const root = container.firstElementChild, plot = root.querySelector('.multi-plot');
  const inspector = root.querySelector('.multi-inspector');
  root.querySelector('[data-multi="area"]').value = area;

  function pointText(key, row, normalizedValue = null) {
    const variable = VARIABLES[key], precision = row.date.length === 7 ? ' · día no especificado' : row.date.length === 4 ? ' · época nominal' : '';
    const quality = key === 'storage' ? row.quality === 'estimated' ? ' · estimación oficial' : ' · registro oficial' : key === 'built_up_area' ? ' · estimación GHSL' : ' · reanálisis ERA5';
    return `${variable.name} · ${labelDate(row.date)}${precision}: ${number(row.value, 2)} ${variable.unit}${normalizedValue === null ? '' : ` · índice ${number(normalizedValue, 1)}`}${quality}`;
  }
  function inspectPoint(target) {
    const row = rowsFor(target.dataset.multiVariable).find(item => item.date === target.dataset.multiPoint);
    if (!row) return;
    inspector.innerHTML = `<strong>${e(pointText(target.dataset.multiVariable, row, target.dataset.multiIndex === undefined ? null : Number(target.dataset.multiIndex)))}</strong><span>${sourceLinks(row)}</span>`;
  }
  function dimensions() {
    const width = Math.max(320, Math.round(plot.getBoundingClientRect().width) || 760);
    lastWidth = width;
    return { width, height: 320, left: 56, right: 20, top: 35, bottom: 48 };
  }
  function renderTimePlot(series) {
    const d = dimensions(), plotWidth = d.width - d.left - d.right, plotHeight = d.height - d.top - d.bottom;
    const domain = observedTimeDomain(series.flatMap(value => value.rows));
    const rangeLabel = root.querySelector('.multi-observed-range');
    if (!domain) { rangeLabel.textContent = ''; plot.innerHTML = '<p class="empty-message">Sin datos visibles en este período. Elige 2022, 2024 u otra variable; los huecos no equivalen a cero.</p>'; return; }
    const { min: minTime, max: maxTime, observedMin, observedMax } = domain;
    const endpointRows = series.flatMap(value => value.rows).filter(usable).sort((a, b) => timestamp(a) - timestamp(b));
    rangeLabel.textContent = `Observaciones: ${labelDate(endpointRows[0].date)} a ${labelDate(endpointRows.at(-1).date)} · eje ajustado a los datos.`;
    const normalized = mode === 'normalized';
    const plotted = series.map(value => ({ ...value, rows: normalized ? normalizeRows(value.rows).rows : value.rows }));
    const values = plotted.flatMap(value => value.rows.filter(usable).map(row => row.value));
    const yMin = normalized ? 0 : Math.min(0, ...values), yMax = normalized ? 100 : Math.max(1, ...values) * 1.08;
    const x = value => d.left + (value - minTime) / (maxTime - minTime) * plotWidth;
    const y = value => d.top + plotHeight - (value - yMin) / (yMax - yMin) * plotHeight;
    const grid = Array.from({ length: 5 }, (_, i) => {
      const value = yMin + (yMax - yMin) * i / 4;
      return `<line class="multi-grid" x1="${d.left}" x2="${d.width - d.right}" y1="${y(value)}" y2="${y(value)}"/><text x="${d.left - 10}" y="${y(value) + 4}" text-anchor="end">${number(value, normalized ? 0 : 1)}</text>`;
    }).join('');
    const tickCount = observedMin === observedMax ? 1 : d.width < 500 ? 3 : 5;
    const axis = Array.from({ length: tickCount }, (_, i) => {
      const time = observedMin + (observedMax - observedMin) * i / Math.max(1, tickCount - 1);
      const span = observedMax - observedMin;
      const format = span > 3 * 365 * DAY ? { year: 'numeric' } : span > 365 * DAY ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' };
      const label = new Intl.DateTimeFormat('es-MX', { ...format, timeZone: 'UTC' }).format(new Date(time));
      return `<text x="${x(time)}" y="${d.height - 19}" text-anchor="${i === 0 ? 'start' : i === tickCount - 1 ? 'end' : 'middle'}">${e(label)}</text>`;
    }).join('');
    const curves = plotted.map((value, seriesIndex) => {
      const paths = timeSeriesSegments(value.rows).map(segment => segment.slice(1).map((row, i) => {
        const previous = segment[i], estimated = [row, previous].some(item => item.quality === 'estimated') && value.key === 'storage';
        return `<path class="multi-line${estimated ? ' is-estimate' : ''}" d="M${x(timestamp(previous))},${y(previous.value)} L${x(timestamp(row))},${y(row.value)}" stroke="${value.color}"${estimated ? ' stroke-dasharray="3 5"' : seriesIndex > 1 ? ` stroke-dasharray="${seriesIndex === 2 ? '7 4' : '2 4'}"` : ''}/>`;
      }).join('')).join('');
      const points = value.rows.filter(usable).map(row => {
        const original = normalized ? { ...row, value: row.originalValue } : row, text = pointText(value.key, original, normalized ? row.value : null);
        const px = x(timestamp(row)), py = y(row.value), monthly = row.date.length === 7, annual = row.date.length === 4;
        const bar = value.key === 'precipitation' ? `<path class="multi-rain-bar" d="M0,${y(0) - py} V0" stroke="${value.color}"/>` : '';
        const mark = monthly ? '<rect x="-3.5" y="-3.5" width="7" height="7" rx="1"/>' : annual ? '<path d="M0,-5 L5,0 L0,5 L-5,0Z"/>' : '<circle r="3"/>';
        return `<g class="multi-point" transform="translate(${px},${py})" tabindex="0" role="button" data-multi-point="${e(row.date)}" data-multi-variable="${value.key}"${normalized ? ` data-multi-index="${row.value}"` : ''} aria-label="${e(text)}" fill="${value.color}"><title>${e(text)}</title>${bar}<circle r="8" class="multi-point-hit"/>${mark}</g>`;
      }).join('');
      return `<g data-series="${value.key}">${value.key === 'precipitation' ? '' : paths}${points}</g>`;
    }).join('');
    const cursor = date.length >= 10 && timestamp(date) >= minTime && timestamp(date) <= maxTime
      ? `<line class="multi-cursor" x1="${x(timestamp(date))}" x2="${x(timestamp(date))}" y1="${d.top}" y2="${d.height - d.bottom}"/>` : '';
    const unitLabel = normalized ? 'Índice 0–100' : unit;
    plot.innerHTML = `<svg viewBox="0 0 ${d.width} ${d.height}" role="group" data-min="${minTime}" data-max="${maxTime}" data-observed-min="${observedMin}" data-observed-max="${observedMax}" aria-labelledby="${id}-graph-title ${id}-graph-desc"><title id="${id}-graph-title">${e(series.map(value => `${value.name} · ${value.unit}`).join('; '))}</title><desc id="${id}-graph-desc">Una gráfica con un eje ${e(unitLabel)}. Los huecos no se unen. Los puntos conservan valores y fechas originales; Enter selecciona su fecha global.</desc>${grid}${axis}<text class="multi-axis-title" x="${d.left}" y="18">${e(unitLabel)}</text>${cursor}${curves}</svg>`;
  }
  function renderCorrelation(series) {
    const explanation = root.querySelector('.multi-explanation');
    if (series.length !== 2) { plot.innerHTML = '<p class="empty-message">Deja visibles exactamente dos variables para explorar su correlación.</p>'; explanation.textContent = 'Usa la leyenda para ocultar series. No se interpolan datos para crear pares.'; return []; }
    const result = correlationPairs(series[0].rows, series[1].rows), { pairs, xMetadata, yMetadata } = result;
    explanation.textContent = `${pairs.length} pares · ${result.r === null ? 'correlación no calculable' : `r = ${number(result.r, 3)}`}. ${result.reason} Correlación no implica causalidad. Almacenamiento mensual se compara solo con meses meteorológicos completos; el día de medición del volumen sigue siendo desconocido. Lluvia y ET₀ se suman en mm/mes; temperatura y humedad se promedian.`;
    if (!pairs.length) { plot.innerHTML = '<p class="empty-message">Sin pares compatibles. Prueba temperatura y humedad en 2022 o 2024.</p>'; return []; }
    const d = dimensions(), xs = pairs.map(row => row.x), ys = pairs.map(row => row.y);
    const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
    plot.innerHTML = `<svg viewBox="0 0 ${d.width} ${d.height}" role="img" aria-label="Dispersión de pares compatibles"><path class="multi-grid" d="M${d.left} 34V${d.height - 55}H${d.width - 20}" fill="none"/>${pairs.map(row => `<circle cx="${d.left + (row.x - xmin) / (xmax - xmin || 1) * (d.width - d.left - 20)}" cy="${d.height - 55 - (row.y - ymin) / (ymax - ymin || 1) * (d.height - 95)}" r="4" fill="${series[1].color}"><title>${e(labelDate(row.date))}: ${number(row.x, 2)} ${e(xMetadata.unit)} / ${number(row.y, 2)} ${e(yMetadata.unit)}</title></circle>`).join('')}<text x="${d.left}" y="${d.height - 28}">${e(xMetadata.name)} · ${e(xMetadata.unit)}</text><text x="${d.left}" y="${d.height - 10}">${number(xmin)} a ${number(xmax)}</text><text x="${d.left}" y="15">${e(yMetadata.name)} · ${e(yMetadata.unit)}</text><text x="${d.left}" y="30">${number(ymin)} a ${number(ymax)}</text></svg>`;
    return pairs.map(row => `<tr><th scope="row">${e(labelDate(row.date))}</th><td>${e(xMetadata.name)}</td><td>${number(row.x, 2)} ${e(xMetadata.unit)}</td><td>${e(yMetadata.name)}: ${number(row.y, 2)} ${e(yMetadata.unit)}</td></tr>`);
  }
  function render() {
    if (destroyed) return;
    const focused = root.contains(container.ownerDocument.activeElement) ? container.ownerDocument.activeElement : null;
    const focusedLegend = focused?.dataset.multiLegend, focusedPoint = focused?.dataset.multiPoint, focusedVariable = focused?.dataset.multiVariable;
    const series = [...selected].map(key => ({ key, ...VARIABLES[key], rows: rowsFor(key) }));
    const available = series.filter(value => value.rows.some(usable) && !muted.has(value.key));
    const units = [...new Set(available.map(value => value.unit))];
    if (!units.includes(unit)) unit = units[0] ?? 'hm³';
    const plotted = mode === 'raw' ? available.filter(value => value.unit === unit) : available;
    root.querySelector('[data-multi="mode"]').value = mode;
    root.querySelector('[data-multi="period"]').value = ['archive', 'custom'].includes(scope) ? scope : ['2022', '2024'].includes(date.slice(0, 4)) ? date.slice(0, 4) : 'year';
    const fullDomain = observedTimeDomain([...selected].flatMap(allRows));
    if (fullDomain && !customStart) {
      customStart = new Date(fullDomain.observedMin).toISOString().slice(0, 10);
      customEnd = new Date(fullDomain.observedMax).toISOString().slice(0, 10);
    }
    root.querySelector('[data-multi="start"]').value = customStart;
    root.querySelector('[data-multi="end"]').value = customEnd;
    root.querySelector('.multi-unit-control').hidden = mode !== 'raw';
    const unitControl = root.querySelector('[data-multi="unit"]');
    unitControl.innerHTML = units.map(value => `<option value="${e(value)}">${e(value)}</option>`).join(''); unitControl.value = unit;
    root.querySelector('.multi-selection-count').textContent = `${selected.size}/${MAX_SERIES}`;
    for (const [key] of Object.entries(VARIABLES)) {
      const count = rowsFor(key).filter(usable).length, checkbox = root.querySelector(`input[value="${key}"]`);
      checkbox.checked = selected.has(key); checkbox.disabled = !selected.has(key) && (!count || selected.size >= MAX_SERIES);
      root.querySelector(`[data-multi-availability="${key}"]`).textContent = count ? `${count} registros` : 'Sin datos en este período';
    }
    root.querySelectorAll('[data-multi-preset]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.multiPreset === preset)));
    root.querySelector('.multi-legend').innerHTML = series.map(value => `<button type="button" data-multi-legend="${value.key}" aria-pressed="${!muted.has(value.key)}" style="--series-color:${value.color}"${value.rows.some(usable) ? '' : ' disabled'}><i aria-hidden="true"></i>${e(value.name)}<small>${value.rows.some(usable) ? muted.has(value.key) ? 'Oculta' : value.unit : 'Sin datos'}</small></button>`).join('');
    root.querySelector('.multi-context').textContent = `${areaName()} · ${scope === 'year' ? `año ${date.slice(0, 4)}` : scope === 'custom' ? `${labelDate(customStart)} a ${labelDate(customEnd)}` : 'archivo disponible'} · fecha global: ${labelDate(date)}${scope === 'archive' ? '. El archivo es contexto completo, no información limitada a esa fecha.' : ''}`;
    const compared = series.filter(value => !muted.has(value.key) && (mode !== 'raw' || value.unit === unit));
    const coverage = sharedTimeCoverage(compared), coverageNote = root.querySelector('.multi-coverage-note');
    coverageNote.hidden = coverage.sufficient;
    coverageNote.textContent = coverage.sufficient ? '' : `${coverage.reason} Prueba otro período o variables.`;
    const excluded = available.filter(value => value.unit !== unit);
    root.querySelector('.multi-unit-note').textContent = mode === 'raw' && excluded.length ? `Eje único en ${unit}. Fuera de esta escala: ${excluded.map(value => `${value.name} (${value.unit})`).join(', ')}. Cambia la unidad o vuelve al índice 0–100 para compararlas.` : '';
    root.querySelector('.multi-unit-note').hidden = !root.querySelector('.multi-unit-note').textContent;
    inspector.textContent = 'Selecciona o enfoca un punto para ver su valor original y fuente.';
    let tableRows;
    if (mode === 'correlation') { root.querySelector('.multi-observed-range').textContent = ''; tableRows = renderCorrelation(plotted); }
    else {
      renderTimePlot(plotted);
      root.querySelector('.multi-explanation').textContent = mode === 'normalized'
        ? 'Cada serie usa su propio mínimo y máximo del período para el índice 0–100; una serie constante se sitúa en 50. La altura no compara unidades ni volúmenes. Consulta los valores originales en cada punto. Los huecos permanecen vacíos.'
        : `Un solo eje en ${unit}; no hay eje secundario. Se unen únicamente registros contiguos de la misma precisión. Los puntos GHSL conservan sus épocas originales.`;
      tableRows = plotted.flatMap(value => value.rows.filter(usable).map(row => `<tr><th scope="row"><button type="button" data-multi-point="${e(row.date)}" data-multi-variable="${value.key}">${e(labelDate(row.date))}</button></th><td>${e(value.name)}</td><td>${number(row.value, 2)} ${e(value.unit)}</td><td>${sourceLinks(row)}${row.date.length === 7 ? ' · día no especificado' : ''}</td></tr>`));
    }
    root.querySelector('.multi-provenance div').innerHTML = `<p>ERA5 es reanálisis de una celda, no estación ni promedio de cuenca. ET₀ no mide evaporación del embalse. Estas variables no constituyen un índice oficial de sequía. GHSL describe superficie construida de un rectángulo de Monterrey, no industria; el almacenamiento corresponde a ${e(areaName())}. Comparar no demuestra causalidad.</p>${series.filter(value => value.rows.some(usable)).map(value => {
      const rows = value.rows.filter(usable), ids = [...new Set(rows.flatMap(row => row.sourceIds ?? [row.sourceId]))];
      return `<p><b>${e(value.name)} · ${e(value.unit)}</b>: ${rows.length} registros · ${e(labelDate(rows[0].date))}–${e(labelDate(rows.at(-1).date))}. ${sourceLinks({ sourceIds: ids })}</p>`;
    }).join('')}`;
    root.querySelector('.multi-table div').innerHTML = tableRows.length ? `<table><caption>${mode === 'correlation' ? 'Pares compatibles usados en la dispersión.' : 'Valores originales de las series visibles; no son índices normalizados.'}</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Variable</th><th scope="col">Valor</th><th scope="col">${mode === 'correlation' ? 'Segunda variable' : 'Fuente y precisión'}</th></tr></thead><tbody>${tableRows.join('')}</tbody></table>` : '<p>No hay datos visibles para esta selección.</p>';
    if (focusedLegend) root.querySelector(`[data-multi-legend="${focusedLegend}"]`)?.focus();
    else if (focusedPoint) [...plot.querySelectorAll('[data-multi-point]')].find(point => point.dataset.multiPoint === focusedPoint && point.dataset.multiVariable === focusedVariable)?.focus();
  }
  function selectDate(value) { date = value; render(); onSelectDate(value); }
  function setPreset(key, notify = true) {
    if (destroyed) return;
    const value = PRESETS[key]; if (!value) throw new Error(`Unknown multivariable preset: ${key}`);
    selected.clear(); value.variables.forEach(variable => selected.add(variable)); muted.clear(); preset = key; scope = value.scope; mode = 'normalized';
    date = value.date ?? urban.observations.filter(row => row.variable === 'built_up_area' && usable(row)).sort((a, b) => timestamp(a) - timestamp(b)).at(-1)?.date ?? date;
    root.querySelector('.multi-selection-status').textContent = ''; render(); if (notify) onSelectDate(date);
  }
  function change(event) {
    const target = event.target, control = target.dataset.multi;
    root.querySelector('.multi-selection-status').textContent = '';
    if (control === 'start' || control === 'end') return;
    if (target.type === 'checkbox' && Object.hasOwn(VARIABLES, target.value)) {
      if (target.checked && !selected.has(target.value) && selected.size >= MAX_SERIES) { target.checked = false; root.querySelector('.multi-selection-status').textContent = 'Puedes comparar hasta 4 series. Desmarca una para añadir otra.'; return; }
      if (target.checked && !rowsFor(target.value).some(usable)) { target.checked = false; root.querySelector('.multi-selection-status').textContent = 'Esta variable no tiene datos en el período seleccionado.'; return; }
      target.checked ? selected.add(target.value) : selected.delete(target.value); muted.delete(target.value); preset = null;
    } else if (control === 'area') area = target.value;
    else if (control === 'mode') mode = target.value;
    else if (control === 'unit') unit = target.value;
    else if (control === 'period') {
      if (target.value === 'custom') { root.querySelector('.multi-date-picker').open = true; root.querySelector('[data-multi="start"]').focus(); target.value = scope === 'custom' ? 'custom' : scope === 'archive' ? 'archive' : ['2022', '2024'].includes(date.slice(0, 4)) ? date.slice(0, 4) : 'year'; return; }
      scope = target.value === 'archive' ? 'archive' : 'year';
      if (target.value === '2022' || target.value === '2024') { selectDate(target.value === '2022' ? '2022' : '2024-06-25'); return; }
    } else return;
    render();
  }
  function click(event) {
    const target = event.target.closest('[data-multi-preset],[data-multi-legend],[data-multi-point],[data-multi-apply]');
    if (!target || !root.contains(target)) return;
    if (target.hasAttribute('data-multi-apply')) {
      const start = root.querySelector('[data-multi="start"]'), end = root.querySelector('[data-multi="end"]');
      const valid = Boolean(start.value && end.value && Number.isFinite(Date.parse(start.value)) && Number.isFinite(Date.parse(end.value)) && Date.parse(start.value) <= Date.parse(end.value));
      start.setAttribute('aria-invalid', String(!valid)); end.setAttribute('aria-invalid', String(!valid));
      if (!valid) { root.querySelector('.multi-selection-status').textContent = 'Elige una fecha inicial anterior o igual a la final.'; start.focus(); return; }
      customStart = start.value; customEnd = end.value; scope = 'custom'; preset = null;
      root.querySelector('.multi-selection-status').textContent = ''; render();
    } else if (target.dataset.multiPreset) setPreset(target.dataset.multiPreset);
    else if (target.dataset.multiLegend) { const key = target.dataset.multiLegend; muted.has(key) ? muted.delete(key) : muted.add(key); render(); }
    else selectDate(target.dataset.multiPoint);
  }
  function preview(event) { const point = event.target.closest('[data-multi-point]'); if (point && root.contains(point)) inspectPoint(point); }
  function key(event) {
    const point = event.target.closest('g[data-multi-point]');
    if (!point || !root.contains(point)) return;
    if (['Enter', ' '].includes(event.key)) { event.preventDefault(); selectDate(point.dataset.multiPoint); }
    else if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      const points = [...plot.querySelectorAll('g[data-multi-point]')], next = points[points.indexOf(point) + (event.key === 'ArrowRight' ? 1 : -1)];
      if (next) { event.preventDefault(); next.focus(); }
    }
  }
  const resize = () => { if (!destroyed && Math.round(plot.getBoundingClientRect().width) > 0 && Math.round(plot.getBoundingClientRect().width) !== lastWidth) render(); };
  const observer = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(resize) : null;
  observer?.observe(plot); if (!observer) win.addEventListener('resize', resize);
  root.addEventListener('change', change); root.addEventListener('click', click); root.addEventListener('keydown', key);
  root.addEventListener('pointerover', preview); root.addEventListener('focusin', preview); render();
  return {
    setDate(value) { if (!destroyed && Number.isFinite(timestamp(value)) && date !== value) { date = value; render(); } },
    setReservoir(value) { if (!destroyed && (value === 'combined' || reservoirs.some(row => row.id === value)) && area !== value) { area = value; root.querySelector('[data-multi="area"]').value = value; render(); } },
    setPreset,
    getState() { return { date, area, mode, scope, preset, unit, customStart, customEnd, selected: [...selected], muted: [...muted] }; },
    destroy() { destroyed = true; observer?.disconnect(); win.removeEventListener('resize', resize); root.remove(); },
  };
}
