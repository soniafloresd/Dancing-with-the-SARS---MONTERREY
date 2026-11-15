import { escapeHtml as e, safeUrl } from './aqua-data.mjs';

const format = (value, digits = 0) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: digits }).format(value);

/** A domestic-use scenario, not measured withdrawals or a supply forecast. */
export function estimateDomesticDemand(population, litresPerPersonPerDay) {
  if (!Number.isInteger(population) || population <= 0 || !Number.isFinite(litresPerPersonPerDay) || litresPerPersonPerDay <= 0) return null;
  const dailyLitres = population * litresPerPersonPerDay;
  const annualHm3 = population * litresPerPersonPerDay * 365 / 1e9;
  return Number.isFinite(dailyLitres) && Number.isFinite(annualHm3) ? { dailyLitres, annualHm3 } : null;
}

export function censusObservations(data) {
  const sources = new Set((data?.sources || []).filter(source => safeUrl(source.url)).map(source => source.id));
  const candidates = (data?.observations || []).filter(row =>
    Number.isInteger(row.year) && row.year >= 1900 && row.year <= 2100 &&
    Number.isInteger(row.population) && row.population > 0 &&
    row.geographyId === data?.geography?.id && row.kind === 'census_published_total' &&
    row.unit === 'persons' && sources.has(row.sourceId));
  // Ambiguous duplicate years are excluded rather than silently choosing a total.
  return candidates.filter(row => candidates.filter(other => other.year === row.year).length === 1)
    .sort((a, b) => a.year - b.year);
}

export function createDemand(element, { data }) {
  const rows = censusObservations(data);
  if (!rows.length) throw new Error('No verified municipal census observations');
  const defaultRate = data.scenario?.defaultLitresPerPersonPerDay;
  if (!estimateDomesticDemand(rows.at(-1).population, defaultRate)) throw new Error('Invalid scenario assumption');
  const state = { year: rows.at(-1).year, rate: defaultRate, view: 'population' };
  const sources = new Map(data.sources.map(source => [source.id, source]));
  const sourceLink = (row, label = `INEGI ${row.year} ↗`) => `<a href="${e(safeUrl(sources.get(row.sourceId)?.url))}" target="_blank" rel="noopener noreferrer">${e(label)}</a>`;
  element.classList.add('demand-module');
  element.innerHTML = `<div class="demand-heading"><div><h3>Población y demanda doméstica</h3><p>Más habitantes pueden requerir más agua. Explora cuánto cambiaría el uso doméstico con un mismo supuesto por persona.</p></div><span class="demand-scope">${e(data.geography.name)}</span></div>
    <div class="demand-controls"><label>Año del censo<select data-demand="year" aria-label="Año del censo">${rows.map(row => `<option value="${row.year}"${row.year === state.year ? ' selected' : ''}>${row.year}</option>`).join('')}</select><small>Solo años con población censal verificada.</small></label>
    <label>Litros por persona al día · supuesto editable<input data-demand="rate" aria-label="Litros por persona al día, supuesto editable" type="number" inputmode="decimal" step="any" value="${state.rate}" aria-describedby="demand-rate-help demand-rate-error"><small id="demand-rate-help">${format(defaultRate)} L es un ejemplo elegido por el proyecto, no consumo medido ni una recomendación.</small></label></div>
    <p class="demand-input-error" id="demand-rate-error" role="status"></p>
    <div class="demand-cards"><article class="demand-card"><span data-demand="population-label"></span><strong data-demand="population"></strong><small>Habitantes · total municipal</small><div data-demand="source"></div></article>
    <article class="demand-card is-assumption"><span>Supuesto por persona</span><strong data-demand="rate-value"></strong><small>Litros al día · editable</small></article>
    <article class="demand-card"><span>Demanda doméstica hipotética</span><strong data-demand="annual"></strong><small data-demand="daily"></small></article></div>
    <p class="demand-answer" data-demand="answer" role="status"></p>
    <div class="demand-chart-controls" role="group" aria-label="Variable de la gráfica"><button type="button" data-demand-view="population" aria-pressed="true">Población censal</button><button type="button" data-demand-view="demand" aria-pressed="false">Demanda hipotética</button></div>
    <div class="demand-chart" data-demand="chart"></div><p class="demand-chart-note" data-demand="chart-note"></p>
    <p class="demand-limits">El municipio de Monterrey no equivale a toda la zona metropolitana ni al rectángulo de los mapas GHSL. Este escenario no indica si habrá suficiente agua.</p>
    <details class="demand-method"><summary>Supuestos, datos y fuentes</summary>
    <p>El cálculo mantiene el mismo supuesto editable en todos los censos. No representa el consumo histórico observado. La población corresponde al municipio según cada censo; no se han armonizado cambios de límites.</p>
    <p><code>Litros diarios = habitantes × litros por persona al día</code><br><code>hm³ anuales = habitantes × litros por persona al día × 365 ÷ 1,000,000,000</code></p>
    <p>Un hm³ equivale a mil millones de litros. La anualización usa siempre 365 días, sin ajuste por año bisiesto. No incluye industria, comercio, agricultura, pérdidas en la red, población flotante ni estacionalidad. No es una estimación de extracciones totales.</p>
    <p>No comparamos este flujo anual con un volumen puntual de las presas para calcular días de abasto: faltan demanda total, aportaciones, operación y otras fuentes de agua.</p>
    <div class="demand-table-scroll"><table><caption>Datos censales y escenario doméstico con el supuesto seleccionado</caption><thead><tr><th scope="col">Censo</th><th scope="col">Habitantes</th><th scope="col">hm³/año hipotéticos</th><th scope="col">Fuente</th></tr></thead><tbody data-demand="table"></tbody></table></div>
    <p>Las fechas son años censales, no fechas de una observación diaria. No se estiman años intermedios ni población actual. Fuentes verificadas: ${e(data.verifiedOn || 'ver metadatos')}.</p>
    </details>`;
  const get = name => element.querySelector(`[data-demand="${name}"]`);
  const rateInput = get('rate');
  const chart = get('chart');
  const chooseYear = year => {
    if (!rows.some(row => row.year === year)) return;
    state.year = year;
    get('year').value = String(year);
    update();
  };

  function drawChart() {
    const demandView = state.view === 'demand';
    const points = rows.map(row => ({ ...row, value: demandView ? estimateDomesticDemand(row.population, state.rate)?.annualHm3 : row.population }));
    const note = get('chart-note');
    if (points.some(point => !Number.isFinite(point.value))) {
      chart.innerHTML = '<p class="empty-message">Introduce un supuesto válido para calcular la demanda.</p>';
      note.textContent = 'La población censal sigue disponible. No sustituimos un supuesto ausente por cero.';
      return;
    }
    const width = Math.max(280, Math.round(chart.clientWidth || 640));
    const height = 270, left = 66, right = 26, top = 40, bottom = 38;
    const maximum = Math.max(...points.map(row => row.value)) * 1.12;
    const first = rows[0].year, last = rows.at(-1).year;
    const x = year => rows.length === 1 ? (width + left - right) / 2 : left + (year - first) / (last - first) * (width - left - right);
    const y = value => top + (1 - value / maximum) * (height - top - bottom);
    const unit = demandView ? 'Demanda · hm³/año' : 'Población · millones';
    const tick = value => format(demandView ? value : value / 1e6, demandView ? 1 : 2);
    const retainFocus = chart.contains(element.ownerDocument.activeElement);
    chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="group" aria-label="${e(unit)}. ${rows.length} censos disponibles; selecciona un punto para consultar sus cifras."><text x="${left}" y="20" class="demand-chart-heading">${e(unit)}</text>${[0, 0.25, 0.5, 0.75, 1].map(fraction => {
      const value = maximum * fraction;
      return `<line class="demand-grid" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/><text x="${left - 10}" y="${y(value) + 4}" text-anchor="end">${tick(value)}</text>`;
    }).join('')}${points.map(row => `<g class="demand-point${demandView ? ' is-demand' : ''}" data-census-year="${row.year}" data-value="${row.value}" role="button" tabindex="0" aria-pressed="${row.year === state.year}" aria-label="Censo ${row.year}: ${format(row.value, demandView ? 2 : 0)} ${demandView ? 'hm³ al año, demanda hipotética' : 'habitantes'}"><title>${row.year}: ${format(row.value, demandView ? 2 : 0)} ${demandView ? 'hm³/año hipotéticos' : 'habitantes'}</title><circle class="demand-point-hit" cx="${x(row.year)}" cy="${y(row.value)}" r="22"/><circle class="demand-point-mark" cx="${x(row.year)}" cy="${y(row.value)}" r="6"/></g><text x="${x(row.year)}" y="${height - 12}" text-anchor="middle">${row.year}</text>`).join('')}</svg>`;
    chart.querySelectorAll('[data-census-year]').forEach(point => {
      point.addEventListener('click', () => chooseYear(Number(point.dataset.censusYear)));
      point.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); chooseYear(Number(point.dataset.censusYear)); }
      });
    });
    if (retainFocus) chart.querySelector(`[data-census-year="${state.year}"]`)?.focus();
    note.textContent = demandView ? `Cada punto aplica el mismo supuesto de ${format(state.rate, 2)} L por persona al día a la población censada. Son escenarios calculados, no registros históricos de consumo. No estimamos los años entre censos.`
      : 'Cada punto es un total municipal publicado por INEGI. Selecciona un censo para ver su cifra. No estimamos los años entre censos.';
  }

  function update() {
    const row = rows.find(item => item.year === state.year);
    const demand = estimateDomesticDemand(row.population, state.rate);
    rateInput.setAttribute('aria-invalid', String(!demand));
    element.querySelector('#demand-rate-error').textContent = demand ? '' : 'Escribe una cantidad de litros mayor que cero para calcular el escenario.';
    get('population-label').textContent = `Población censada · ${row.year}`;
    get('population').textContent = format(row.population);
    get('source').innerHTML = sourceLink(row);
    get('rate-value').textContent = demand ? format(state.rate, 2) : 'Sin supuesto';
    get('annual').textContent = demand ? `${format(demand.annualHm3, 2)} hm³/año` : 'Sin cálculo';
    get('daily').textContent = demand ? `${format(demand.dailyLitres, 2)} litros al día` : 'Falta un supuesto válido';
    get('answer').textContent = demand ? `En el censo de ${row.year}, el municipio de Monterrey tenía ${format(row.population)} habitantes. Si cada persona utilizara ${format(state.rate, 2)} litros diarios, el uso doméstico sería de ${format(demand.annualHm3, 2)} hm³ al año. Es un escenario editable, no consumo medido.`
      : `El censo de ${row.year} registró ${format(row.population)} habitantes en el municipio de Monterrey. Introduce un supuesto válido para explorar la demanda doméstica.`;
    get('table').innerHTML = rows.map(item => {
      const annual = estimateDomesticDemand(item.population, state.rate)?.annualHm3;
      return `<tr><th scope="row">${item.year}</th><td>${format(item.population)}</td><td>${Number.isFinite(annual) ? format(annual, 2) : 'Sin cálculo'}</td><td>${sourceLink(item)}</td></tr>`;
    }).join('');
    element.querySelectorAll('[data-demand-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.demandView === state.view)));
    drawChart();
  }
  get('year').addEventListener('change', event => chooseYear(Number(event.target.value)));
  rateInput.addEventListener('input', () => {
    const raw = rateInput.value.trim();
    state.rate = raw ? Number(raw) : null;
    update();
  });
  element.querySelectorAll('[data-demand-view]').forEach(button => button.addEventListener('click', () => { state.view = button.dataset.demandView; update(); }));
  const ResizeObserverClass = element.ownerDocument.defaultView?.ResizeObserver;
  const observer = ResizeObserverClass ? new ResizeObserverClass(drawChart) : null;
  observer?.observe(chart);
  update();
  return { getState: () => ({ ...state }), destroy: () => { observer?.disconnect(); element.replaceChildren(); } };
}

export async function loadDemand(element, fetcher = globalThis.fetch) {
  element.innerHTML = '<p class="empty-message" role="status">Cargando censos de población…</p>';
  try {
    const response = await fetcher('/data/demand/population.json');
    if (!response.ok) throw new Error('Census data unavailable');
    return createDemand(element, { data: await response.json() });
  } catch {
    element.innerHTML = '<p class="empty-message">No pudimos cargar los censos. <button class="quiet-button" type="button">Reintentar</button></p>';
    element.querySelector('button').addEventListener('click', () => loadDemand(element, fetcher));
    return null;
  }
}
if (typeof document !== 'undefined') {
  const element = document.getElementById('demand-module');
  if (element) loadDemand(element);
}
