import { COLORS, labelDate, number, timestamp, escapeHtml, qualityLabel, safeUrl } from './aqua-data.mjs';

const DAY = 86400000;
const AREA_IDS = ['cerro-prieto', 'la-boca', 'el-cuchillo', 'combined'];
const granularity = row => row.granularity ?? (row.date.length === 7 ? 'month' : 'day');
const usable = row => Number.isFinite(row.value) && ['observed', 'estimated'].includes(row.quality);

export function reportedFillPercentage(row) {
  return row.areaId !== 'combined' && row.fillPercentageUnit === '%' &&
    row.flags?.includes('reported_fill_percentage_not_derived') && Number.isFinite(row.fillPercentage)
    ? row.fillPercentage : null;
}

export function chartYearDomain(year, now = new Date()) {
  const value = Number(year);
  if (!Number.isInteger(value) || value < 1975 || value > now.getUTCFullYear()) throw Error(`Unsupported chart year: ${year}`);
  return { min: Date.UTC(value, 0, 1), max: value === now.getUTCFullYear() ? now.getTime() : Date.UTC(value + 1, 0, 1) - 1 };
}

export function chartRangeRows(rows, range, year = null, now = new Date()) {
  const domain = range === 'year' ? chartYearDomain(year, now) : null;
  return rows.filter(row => row.variable === 'storage' && row.unit === 'hm3' && AREA_IDS.includes(row.areaId) && Number.isFinite(timestamp(row)))
    .filter(row => range === '2022' ? granularity(row) === 'month' && row.date >= '2021-10' && row.date <= '2022-09'
      : range === 'alberto' ? granularity(row) === 'day' && row.date >= '2024-06-01' && row.date <= '2024-07-31'
        : domain ? timestamp(row) >= domain.min && timestamp(row) <= domain.max : true)
    .sort((a, b) => timestamp(a) - timestamp(b));
}

export function chartAvailability(observations, visibleAreaIds = AREA_IDS, now = new Date()) {
  const visible = new Set(visibleAreaIds);
  const rows = chartRangeRows(observations, 'archive', null, now).filter(row => visible.has(row.areaId) && usable(row));
  const years = [...new Set(rows.map(row => Number(row.date.slice(0, 4))))]
    .filter(year => year >= 1975 && year <= now.getUTCFullYear() && chartRangeRows(rows, 'year', year, now).length > 0)
    .sort((a, b) => b - a);
  const ranges = ['2022', 'alberto', 'archive'].filter(value => chartRangeRows(rows, value, null, now).length > 0);
  return { years, ranges };
}

export function chartGapIntervals(rows, min, max, maxGapDays = 45) {
  const times = [...new Set(rows.filter(usable).map(timestamp).filter(t => t >= min && t <= max))].sort((a, b) => a - b);
  if (!times.length) return [{ start: min, end: max }];
  const boundaries = [min, ...times, max];
  return boundaries.slice(1).flatMap((end, i) => end - boundaries[i] > maxGapDays * DAY ? [{ start: boundaries[i], end }] : []);
}

export function chartSegments(rows, maxGapDays = 45) {
  const groups = new Map(), result = [];
  for (const row of rows) {
    const key = granularity(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const group of groups.values()) {
    let segment = [];
    for (const row of group.sort((a, b) => timestamp(a) - timestamp(b))) {
      if (!usable(row) || (segment.length && timestamp(row) - timestamp(segment.at(-1)) > maxGapDays * DAY)) {
        if (segment.length) result.push(segment);
        segment = [];
      }
      if (usable(row)) segment.push(row);
    }
    if (segment.length) result.push(segment);
  }
  return result;
}

let chartInstance = 0;

export function createStorageChart(container, { observations = [], sources = [], reservoirs = [], onSelectDate = () => {} } = {}) {
  if (!container) throw Error('Storage chart needs a container');
  const prefix = `aq-storage-${++chartInstance}`;
  const sourceMap = new Map(sources.map(source => [source.id, source]));
  const names = { 'cerro-prieto': 'Cerro Prieto', 'la-boca': 'La Boca', 'el-cuchillo': 'El Cuchillo', combined: 'Las tres presas' };
  reservoirs.forEach(area => { if (AREA_IDS.includes(area.id) && area.name) names[area.id] = area.name; });
  const visible = new Set(AREA_IDS);
  let range = '2022', selectedDate = null, chartRows = [], destroyed = false;
  let windowYear = null, lastWindowYear = null;
  let availability = { years: [], ranges: [] };
  let lastWidth = 0, resizeFrame = null;

  container.innerHTML = `<section class="aq-storage-chart" aria-labelledby="${prefix}-title">
    <div class="aq-chart-heading"><div><p class="aq-chart-eyebrow">EL AGUA EN EL TIEMPO</p><h3 id="${prefix}-title">Lo que guardan las presas</h3></div><span class="aq-chart-unit">Volumen · hm³</span></div>
    <p class="aq-chart-unit-description">Un hm³ equivale a un millón de metros cúbicos almacenados. El volumen publicado es independiente del área observada por radar.</p>
    <div class="aq-chart-ranges" role="group" aria-label="Período de almacenamiento">
      <button type="button" data-chart-range="2022" aria-pressed="true">Sequía 2022</button>
      <button type="button" data-chart-range="alberto" aria-pressed="false">Alberto 2024</button>
      <button type="button" data-chart-range="archive" aria-pressed="false">Archivo</button>
    </div>
    <div class="aq-chart-window"><label for="${prefix}-year">Explorar un año</label><select id="${prefix}-year" data-chart-year></select><span>Solo años con registros de las presas visibles.</span></div>
    <div class="aq-chart-series" role="group" aria-label="Mostrar u ocultar presas">${AREA_IDS.map(id => `<button type="button" data-chart-series="${id}" aria-pressed="true" style="--series-color:${COLORS[id]}"><span class="aq-chart-swatch" aria-hidden="true"></span>${escapeHtml(names[id])}</button>`).join('')}</div>
    <p class="aq-chart-story"></p>
    <div class="aq-chart-plot"></div>
    <div class="aq-chart-date-status" aria-live="polite"></div>
    <div class="aq-chart-inspect" aria-live="polite" aria-atomic="true"><p>Explora un punto para conocer su fecha y fuente.</p></div>
    <p class="aq-chart-gap-note"><span class="aq-chart-estimate-icon" aria-hidden="true">◇</span> Rombo y línea discontinua: estimación oficial. Sombra: más de 45 días sin registros de las series visibles. Los huecos permanecen sin datos; no se completan las curvas.</p>
    <details class="aq-chart-table"><summary>Consultar los datos en una tabla <span class="aq-chart-table-count"></span></summary><div class="aq-chart-table-scroll"></div></details>
  </section>`;
  const root = container.querySelector('.aq-storage-chart');
  const plot = root.querySelector('.aq-chart-plot');
  const inspector = root.querySelector('.aq-chart-inspect');
  const status = root.querySelector('.aq-chart-date-status');
  const sourceLinks = row => [...new Set(row.sourceIds ?? [row.sourceId])].filter(Boolean).map(id => {
    const source = sourceMap.get(id), href = safeUrl(source?.url);
    return href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.title ?? source.provider ?? id)} <span aria-hidden="true">↗</span></a>` : `<span>${escapeHtml(source?.title ?? 'Fuente no disponible')}</span>`;
  }).join('');
  const observationLabel = row => `${names[row.areaId]}; ${labelDate(row.date)}; ${number(row.value, 3)} hectómetros cúbicos; ${qualityLabel(row.quality)}`;

  function inspect(row) {
    if (!row || !usable(row)) return;
    const fill = reportedFillPercentage(row);
    inspector.innerHTML = `<div class="aq-chart-inspect-value"><span class="aq-chart-inspect-name" style="--series-color:${COLORS[row.areaId]}">${escapeHtml(names[row.areaId])}</span><strong>${number(row.value, 3)} <small>hm³</small></strong><span>${escapeHtml(labelDate(row.date))}</span><span class="aq-chart-quality ${row.quality === 'estimated' ? 'is-estimate' : ''}">${escapeHtml(qualityLabel(row.quality))}</span>${fill !== null ? `<span class="aq-chart-published-fill">Llenado publicado: ${number(fill, 2)} %</span>` : ''}</div><div class="aq-chart-inspect-sources">${row.areaId === 'combined' ? '<span>Suma de las tres presas en el mismo período. Los porcentajes no se suman.</span>' : ''}${fill !== null ? '<span>Porcentaje transcrito del informe; no calculado con una capacidad supuesta.</span>' : ''}${granularity(row) === 'month' ? '<span>El informe identifica el mes; no especifica el día de medición.</span>' : ''}${row.flags?.includes('source_pdf_download_blocked') ? '<span>Tabla oficial consultada como texto indexado; descarga del PDF bloqueada.</span>' : ''}${sourceLinks(row)}</div>`;
  }

  function renderInspector() {
    const row = chartRows.find(item => usable(item) && item.date === selectedDate && item.areaId === 'combined') ?? chartRows.find(item => usable(item) && item.date === selectedDate);
    if (row) inspect(row);
    else inspector.innerHTML = selectedDate
      ? `<p>Sin observación exacta para <strong>${escapeHtml(labelDate(selectedDate))}</strong> en este intervalo y las series visibles. Los registros mensuales conservan su precisión mensual; no se asignan a un día.</p>`
      : '<p>Explora un punto para conocer su fecha y fuente.</p>';
  }

  function select(row) {
    if (!row || !usable(row)) return;
    selectedDate = row.date;
    inspect(row);
    renderCursor();
    onSelectDate(row.date);
  }

  function renderTable() {
    root.querySelector('.aq-chart-table-count').textContent = `(${chartRows.length})`;
    root.querySelector('.aq-chart-table-scroll').innerHTML = chartRows.length ? `<table><caption>Almacenamiento publicado. hm³ equivale a un millón de metros cúbicos. Los porcentajes se muestran solo cuando están publicados en la fuente; — significa no disponible.</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Presa</th><th scope="col">hm³</th><th scope="col">Tipo</th><th scope="col">% publicado</th><th scope="col">Fuente</th></tr></thead><tbody>${chartRows.map((row, index) => `<tr><th scope="row"><button type="button" data-chart-point="${index}"${usable(row) ? '' : ' disabled'} aria-label="Seleccionar ${escapeHtml(observationLabel(row))}">${escapeHtml(labelDate(row.date))}</button></th><td>${escapeHtml(names[row.areaId])}</td><td>${number(row.value, 3)}</td><td>${escapeHtml(qualityLabel(row.quality))}${granularity(row) === 'month' ? ' · mensual' : ''}</td><td>${number(reportedFillPercentage(row), 2)}</td><td>${sourceLinks(row)}</td></tr>`).join('')}</tbody></table>` : '<p>No hay registros para las series seleccionadas.</p>';
  }

  function renderCursor() {
    const svg = plot.querySelector('svg');
    const cursor = svg?.querySelector('.aq-chart-cursor');
    let t = selectedDate ? timestamp(selectedDate) : NaN;
    const min = svg ? Number(svg.dataset.min) : NaN, max = svg ? Number(svg.dataset.max) : NaN;
    if (range === 'year' && /^\d{4}(-\d{2})?$/.test(selectedDate ?? '') && selectedDate.startsWith(String(windowYear))) t = Math.min(t, max);
    const inRange = Number.isFinite(t) && t >= min && t <= max;
    cursor?.setAttribute('visibility', inRange ? 'visible' : 'hidden');
    if (inRange && cursor) {
      const left = Number(svg.dataset.left), width = Number(svg.dataset.plotWidth);
      const x = left + (t - min) / (max - min) * width;
      cursor.setAttribute('x1', x); cursor.setAttribute('x2', x);
    }
    plot.querySelectorAll('[data-chart-point]').forEach(point => point.classList.toggle('is-selected', chartRows[Number(point.dataset.chartPoint)]?.date === selectedDate));
    status.innerHTML = selectedDate ? `Fecha explorada: <strong>${escapeHtml(labelDate(selectedDate))}</strong>${inRange ? '' : ` <span>· Fuera de este período.</span>${availability.ranges.includes('archive') ? ' <button type="button" data-chart-range="archive">Ver archivo</button>' : ''}`}` : 'Selecciona un registro para situarlo en la línea de tiempo.';
  }

  function renderPlot() {
    const width = Math.max(320, Math.round(plot.getBoundingClientRect().width) || 720);
    lastWidth = width;
    const height = width < 480 ? 270 : 300;
    const left = width < 480 ? 44 : 54, right = 16, top = 26, bottom = 43;
    const pw = width - left - right, ph = height - top - bottom;
    const values = chartRows.filter(usable);
    if (!values.length) {
      plot.innerHTML = `<div class="aq-chart-empty"><strong>${visible.size ? 'Sin registros en este período' : 'Elige una presa para explorar'}</strong><p>${visible.size ? 'Consulta el archivo para ver las fechas disponibles.' : 'Activa una serie en los controles superiores.'}</p></div>`;
      renderCursor();
      return;
    }
    const times = values.map(timestamp);
    let min = Math.min(...times), max = Math.max(...times);
    const padding = min === max ? DAY : (max - min) * 0.03;
    min -= padding; max += padding;
    const largest = Math.max(1, ...values.map(row => row.value));
    const power = 10 ** Math.floor(Math.log10(largest));
    const step = power / 2;
    const ceiling = Math.ceil(largest / step) * step;
    const x = row => left + (timestamp(row) - min) / (max - min) * pw;
    const y = row => top + ph - row.value / ceiling * ph;
    const grid = (values.length ? Array.from({ length: 5 }, (_, i) => {
      const value = ceiling * i / 4, py = top + ph - i * ph / 4;
      return `<line x1="${left}" y1="${py}" x2="${width - right}" y2="${py}" class="aq-chart-grid"/><text x="${left - 10}" y="${py + 4}" text-anchor="end" class="aq-chart-axis">${number(value, value < 10 ? 1 : 0)}</text>`;
    }) : []).join('');
    const dates = [...new Map(values.map(row => [row.date, row])).values()];
    const tickCount = Math.max(3, Math.min(6, Math.floor(pw / 110)));
    const ticks = [...new Set(Array.from({ length: tickCount }, (_, i) => {
      const target = min + (max - min) * i / (tickCount - 1);
      return dates.reduce((best, row) => Math.abs(timestamp(row) - target) < Math.abs(timestamp(best) - target) ? row : best);
    }))];
    const axis = ticks.map((row, i) => `<text x="${x(row)}" y="${height - 13}" text-anchor="${i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'}" class="aq-chart-axis">${escapeHtml(labelDate(row.date))}</text>`).join('');
    const gaps = visible.size ? chartGapIntervals(chartRows, min, max).map(gap => `<rect class="aq-chart-gap" x="${left + (gap.start - min) / (max - min) * pw}" y="${top}" width="${(gap.end - gap.start) / (max - min) * pw}" height="${ph}"><title>Intervalo sin registros de las series visibles; no representa volumen cero.</title></rect>`).join('') : '';
    const lines = AREA_IDS.filter(id => visible.has(id)).map(id => chartSegments(chartRows.filter(row => row.areaId === id)).map(segment => segment.slice(1).map((row, i) => {
      const before = segment[i], estimated = before.quality === 'estimated' || row.quality === 'estimated';
      return `<path d="M${x(before)},${y(before)} L${x(row)},${y(row)}" class="aq-chart-line ${id === 'combined' ? 'is-combined' : ''} ${estimated ? 'is-estimate' : ''}" stroke="${COLORS[id]}"/>`;
    }).join('')).join('')).join('');
    const points = chartRows.map((row, index) => {
      if (!usable(row)) return '';
      const px = x(row), py = y(row), estimate = row.quality === 'estimated';
      const marker = estimate ? `<path d="M0,-5.5 L5.5,0 L0,5.5 L-5.5,0 Z"/>` : granularity(row) === 'month' ? '<rect x="-3.7" y="-3.7" width="7.4" height="7.4" rx="1"/>' : '<circle r="4"/>';
      return `<g class="aq-chart-point ${estimate ? 'is-estimate' : ''}" data-chart-point="${index}" transform="translate(${px},${py})" tabindex="0" role="button" aria-label="${escapeHtml(observationLabel(row))}" style="--series-color:${COLORS[row.areaId]}"><title>${escapeHtml(observationLabel(row))}</title><circle r="12" class="aq-chart-hit"/><circle r="8" class="aq-chart-focus"/><g class="aq-chart-marker">${marker}</g></g>`;
    }).join('');
    plot.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="group" aria-labelledby="${prefix}-svg-title ${prefix}-svg-description" data-min="${min}" data-max="${max}" data-left="${left}" data-plot-width="${pw}"><title id="${prefix}-svg-title">Volumen almacenado de las presas en hectómetros cúbicos</title><desc id="${prefix}-svg-description">Registros publicados. Cuadrados: mes sin día especificado. Círculos: fecha diaria. Rombos: estimaciones. Los huecos de más de 45 días no se unen y se sombrean. Cada punto se puede seleccionar con Enter. Una tabla accesible aparece debajo.</desc>${gaps}${grid}${axis}<line class="aq-chart-cursor" x1="0" x2="0" y1="${top - 8}" y2="${top + ph}" visibility="hidden"/>${lines}${points}<text x="${left}" y="13" class="aq-chart-axis">hm³</text></svg>`;
    renderCursor();
  }

  function render() {
    if (destroyed) return;
    availability = chartAvailability(observations, visible);
    if (availability.ranges.length && (range === 'year' ? !availability.years.includes(windowYear) : !availability.ranges.includes(range))) {
      windowYear = availability.years[0] ?? null;
      range = windowYear === null ? 'archive' : 'year';
    }
    chartRows = chartRangeRows(observations, range, windowYear).filter(row => visible.has(row.areaId));
    const yearSelect = root.querySelector('[data-chart-year]');
    yearSelect.innerHTML = `<option value="" disabled>${availability.years.length ? 'Elegir año' : 'Sin años disponibles'}</option>${availability.years.map(year => `<option value="${year}">${year}</option>`).join('')}`;
    yearSelect.value = range === 'year' ? String(windowYear) : '';
    yearSelect.disabled = !availability.years.length;
    root.querySelectorAll('[data-chart-range]').forEach(button => {
      const available = availability.ranges.includes(button.dataset.chartRange);
      button.hidden = !available; button.disabled = !available;
      button.setAttribute('aria-pressed', String(available && button.dataset.chartRange === range));
    });
    root.querySelectorAll('[data-chart-series]').forEach(button => button.setAttribute('aria-pressed', String(visible.has(button.dataset.chartSeries))));
    root.querySelector('.aq-chart-story').textContent = !availability.ranges.length
      ? 'Activa una presa con registros para explorar sus fechas disponibles.'
      : range === 'year'
      ? `Registros disponibles de ${windowYear}. El eje se ajusta a sus fechas; los huecos no se completan. Los registros mensuales no especifican el día de medición.`
      : range === '2022'
      ? 'La caída durante la sequía. Registros mensuales de octubre de 2021 a septiembre de 2022; septiembre es una estimación oficial.'
      : range === 'alberto'
        ? 'Antes y después de Alberto: dos cortes oficiales de CONAGUA, 16 y 25 de junio de 2024. La línea une ambos cortes; no representa mediciones de los días intermedios.'
        : 'El archivo disponible tiene huecos. Cuadrados: registros mensuales sin día especificado; círculos: fechas diarias. Los meses se ubican al cierre del período para ordenar, sin afirmar una medición ese día.';
    renderPlot(); renderTable();
    renderInspector();
  }

  function selectRange(value, year = null) {
    if (value === 'year' ? !availability.years.includes(year) : !availability.ranges.includes(value)) return;
    range = value; windowYear = year;
    const latest = chartRangeRows(observations, range, windowYear).filter(row => visible.has(row.areaId) && usable(row)).at(-1);
    selectedDate = latest?.date ?? null;
    if (selectedDate) lastWindowYear = Number(selectedDate.slice(0, 4));
    render();
    if (selectedDate) onSelectDate(selectedDate);
  }

  function click(event) {
    const target = event.target.closest('[data-chart-range], [data-chart-series], [data-chart-point]');
    if (!target || !root.contains(target)) return;
    if (target.dataset.chartRange) selectRange(target.dataset.chartRange);
    else if (target.dataset.chartSeries) {
      const id = target.dataset.chartSeries;
      if (visible.has(id)) visible.delete(id); else visible.add(id);
      render();
    } else select(chartRows[Number(target.dataset.chartPoint)]);
  }
  function change(event) {
    if (event.target.matches('[data-chart-year]') && event.target.value) selectRange('year', Number(event.target.value));
  }
  function preview(event) {
    const point = event.target.closest('[data-chart-point]');
    if (point && root.contains(point)) inspect(chartRows[Number(point.dataset.chartPoint)]);
  }
  function keydown(event) {
    const point = event.target.closest('g[data-chart-point]');
    if (point && ['Enter', ' '].includes(event.key)) { event.preventDefault(); select(chartRows[Number(point.dataset.chartPoint)]); }
    else if (point && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      const points = [...plot.querySelectorAll('g[data-chart-point]')];
      const next = points[points.indexOf(point) + (event.key === 'ArrowRight' ? 1 : -1)];
      if (next) { event.preventDefault(); next.focus(); }
    }
  }
  root.addEventListener('click', click);
  root.addEventListener('pointerover', preview);
  root.addEventListener('focusin', preview);
  root.addEventListener('keydown', keydown);
  root.addEventListener('change', change);
  const resize = () => {
    if (destroyed || Math.round(plot.getBoundingClientRect().width) === lastWidth) return;
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => { if (!destroyed) renderPlot(); });
  };
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  observer?.observe(plot);
  if (!observer) window.addEventListener('resize', resize);
  render();
  return {
    setDate(date) { if (!destroyed) { selectedDate = date; renderCursor(); renderInspector(); } },
    setWindow(year) {
      if (destroyed) return;
      const next = year === null || year === undefined ? null : Number(year);
      if (next !== null) chartYearDomain(next);
      if (next === lastWindowYear) return;
      lastWindowYear = next;
      if (next === null) return;
      if (!availability.years.includes(next)) { render(); return; }
      windowYear = next; range = 'year'; render();
    },
    setRange(value) {
      if (!['2022', 'alberto', 'all', 'archive'].includes(value)) throw Error(`Unknown storage chart range: ${value}`);
      if (!destroyed) {
        const next = value === 'all' ? 'archive' : value;
        if (availability.ranges.includes(next)) { range = next; windowYear = null; }
        render();
      }
    },
    destroy() { destroyed = true; cancelAnimationFrame(resizeFrame); observer?.disconnect(); window.removeEventListener('resize', resize); root.removeEventListener('click', click); root.removeEventListener('pointerover', preview); root.removeEventListener('focusin', preview); root.removeEventListener('keydown', keydown); root.removeEventListener('change', change); root.remove(); },
  };
}
