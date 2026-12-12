import { escapeHtml as e } from './aqua-data.mjs';
import { scenarioEvidence } from './scenario-evidence.mjs';
import { getPrecipitation } from './precipitation.mjs';

// These questions draw on different spatial units. Never ascribe a municipal
// census, groundwater budget or weather grid cell to the selected reservoir.
export function createContext({ t, date, number, sar, urban, storage, json, selectCase, sync }) {
  const root = document.getElementById('context');
  const buttons = [...document.querySelectorAll('[data-topic]')];
  const query = new URLSearchParams(location.search);
  let topic = buttons.find((b) => b.dataset.topic === query.get('topic'))?.dataset.topic ?? 'rain';
  const initial = Number(query.get('liters'));
  let selected,
    area,
    liters = initial >= 50 && initial <= 250 && initial % 10 === 0 ? initial : 100;
  const study = sar.observations
    .filter((r) => r.areaId === 'la-boca' && r.date.startsWith('2022-'))
    .sort((a, b) => a.date.localeCompare(b.date));
  const cache = new Map();
  function local(key, load) {
    if (!cache.has(key))
      cache.set(
        key,
        load().catch((err) => {
          cache.delete(key);
          throw err;
        }),
      );
    return cache.get(key);
  }
  const link = (url, label) => `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(label)} ↗</a>`;
  const explanation = (title, body, source = '') =>
    `<div class="interpret"><h3>${title}</h3><p>${body}</p>${source}</div>`;

  async function rain(box, row, refresh = false) {
    const current = study.find((o) => o.id === row.id);
    const observations = await Promise.all(
      study.map((r) => {
        if (refresh === true && r === current) return getPrecipitation(r.date, { refresh: true });
        return local(r.id, () => getPrecipitation(r.date));
      }),
    );
    if (observations.length !== 3 || study.some((o) => !Number.isFinite(o.value))) throw Error('Missing dates');
    const peak = Math.max(...observations.map((r) => r.totalMm), 1);
    const areaMax = Math.max(...study.map((o) => o.value));
    const active = observations.find((r) => r.date === row.date.slice(0, 10) && current);
    const laterWetter = observations[1].totalMm > observations[0].totalMm && study[1].value < study[0].value;
    box.innerHTML = `<div class="rain-plot">
   <div class="plot-head"><b>La Boca · 2022</b><span>${t('Rain · prior 30 days', 'Lluvia · 30 días previos')}</span><span>${t('Radar area', 'Área radar')}</span></div>
   ${observations
     .map(
       (r, i) => `<button class="plot-row" aria-pressed="${active === r}" data-case="${r.date}">
   <b>${date(r.date, true)}</b>
   <span>${number(r.totalMm)} mm<i style="width:${(100 * r.totalMm) / peak}%"></i></span>
   <span>${number(study[i].value)} km²<i style="width:${(100 * study[i].value) / areaMax}%"></i></span></button>`,
     )
     .join('')}
   <p class="note">${t('Select a pass to open its map. Each column has its own scale.', 'Elige una fecha para ver el mapa. Cada columna tiene su propia escala.')}</p></div>
   ${explanation(
     t('Does more rain mean more water?', '¿Más lluvia significa más agua?'),
     (laterWetter
       ? t(
           'Regional rainfall estimates were higher before the July pass than before January’s. Yet radar found a smaller pool. ',
           'La lluvia regional estimada fue mayor antes de la imagen de julio que antes de la de enero. Aun así, el radar detectó un área menor. ',
         )
       : '') +
       t(
         'Water stored depends on inflows, evaporation, releases and withdrawals. Three short windows cannot establish drought or its cause.',
         'El volumen depende de entradas, evaporación, descargas y extracciones. Tres periodos cortos no bastan para establecer una sequía ni su causa.',
       ),
   )}
   <div class="rain-meta"><p>${t('NASA POWER · MERRA-2 modeled regional rainfall, 0.5° × 0.625° grid. This is neither a station reading nor a basin average.', 'NASA POWER · Lluvia regional modelada por MERRA-2, rejilla de 0.5° × 0.625°. No es una medición de estación ni un promedio de cuenca.')}</p>
   ${
     active
       ? `<p role="status">${date(active.start, true)} – ${date(active.end, true)} UTC · ${active.warning ? t('Refresh failed. ', 'Falló la actualización. ') : ''}${active.source === 'live' ? t('Live for this date only. Other rows use the archive', 'En línea solo para esta fecha. Las demás usan el archivo') : t('Saved query', 'Consulta guardada')} · ${date(active.fetchedAt, true)} ${active.fetchedAt.slice(11, 16)} UTC</p>
     <div class="sources"><button class="secondary" data-refresh>${t('Refresh POWER', 'Actualizar POWER')}</button>
     ${link(active.url, t('Source query', 'Consulta original'))}<a href="data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(active, null, 2))}" download="power-${active.date}.json">${t('Daily values', 'Datos diarios')} · JSON</a></div>`
       : `<p>${t('This case covers three La Boca passes only. Select one to inspect the source.', 'Este caso solo cubre tres fechas de La Boca. Elige una para revisar la fuente.')}</p>`
   }
   </div>`;
    for (const b of box.querySelectorAll('[data-case]')) b.onclick = () => selectCase(b.dataset.case);
    const reload = box.querySelector('[data-refresh]');
    if (reload)
      reload.onclick = async () => {
        reload.disabled = true;
        const status = box.querySelector('[role=status]');
        status.textContent = t('Checking NASA POWER…', 'Consultando NASA POWER…');
        try {
          await rain(box, row, true);
          box.querySelector('[data-refresh]')?.focus({ preventScroll: true });
        } catch {
          reload.disabled = false;
          status.textContent = t(
            'Update unavailable. Previous results retained.',
            'Actualización no disponible. Se conservan los resultados anteriores.',
          );
        }
      };
  }
  async function city(box) {
    const census = await local('city', () => json('/data/demand/population.json'));
    const pop = census.observations.find((r) => r.year === 2020);
    const [first, last] = ['1975', '2020'].map((d) =>
      urban.observations.find((r) => r.variable === 'built_up_area' && r.date === d),
    );
    if (!first || !last || !pop) throw Error('Missing city data');
    const source = (r) => urban.sources.find((s) => s.id === r.sourceId).url;
    box.innerHTML =
      explanation(
        t('Built area and water use', 'Construcción y consumo'),
        t(
          `GHSL estimates ${number(first.value)} km² of built surface in 1975 and ${number(last.value)} km² in 2020 within a fixed study rectangle. Growth can add demand. Built area alone cannot explain changes in a reservoir.`,
          `GHSL estima ${number(first.value)} km² de construcción en 1975 y ${number(last.value)} km² en 2020 en un rectángulo fijo. El crecimiento puede aumentar la demanda. Por sí solo no explica los cambios en una presa.`,
        ),
        [first, last].map((r) => link(source(r), 'GHSL ' + r.date + ' ZIP')).join(' · '),
      ) +
      `<div><h3>${t('What if daily use changes?', '¿Y si cambia el consumo diario?')}</h3><p>${t('Monterrey municipality', 'Municipio de Monterrey')} · ${number(pop.population)} ${t('people', 'habitantes')} · ${link(census.sources.find((s) => s.id === pop.sourceId).url, 'INEGI 2020')}</p>
    <label>${t('Assumed liters per person per day', 'Litros supuestos por persona al día')} <input type="range" min="50" max="250" value="${liters}" step="10"></label>
    <output></output><p>${t('Illustrative household demand over 365 days. Actual consumption and municipal boundaries differ from the GHSL measure.', 'Demanda doméstica hipotética de 365 días. El censo municipal y el área de GHSL tienen límites distintos. El consumo real se desconoce.')}</p></div>`;
    const input = box.querySelector('input');
    input.oninput = (event) => {
      liters = input.valueAsNumber;
      if (event) sync();
      box.querySelector('output').textContent =
        `${input.value} L → ${number((pop.population * input.valueAsNumber * 365) / 1e9)} hm³/${t('year', 'año')}`;
    };
    input.oninput();
  }
  async function aquifer(box) {
    const g = await local('aquifer', () => json('/data/groundwater/index.json'));
    const r = g.records.find((x) => x.id === '1906');
    box.innerHTML =
      explanation(
        t('Is groundwater running out?', '¿Se agota el agua subterránea?'),
        t(
          'Monterrey’s metropolitan aquifer has a negative annual administrative balance. It indicates pressure on the resource. It cannot tell us the stored amount, the date a well will run dry or the effect on this reservoir.',
          'El acuífero metropolitano de Monterrey tiene un balance administrativo anual negativo. Indica presión sobre el recurso. No determina cuánto queda, cuándo se secará un pozo ni el efecto en esta presa.',
        ),
        link(r.tableSourceUrl, 'CONAGUA · ' + date(r.publicationDate, true)),
      ) +
      `<div><h3>${t('Annual balance', 'Balance anual')} · hm³/${t('year', 'año')}</h3><dl class="budget">${[
        [t('Recharge', 'Recarga'), r.rechargeHm3Year],
        [t('Committed natural discharge', 'Descarga natural comprometida'), -r.naturalDischargeHm3Year],
        [t('Administrative extraction', 'Extracción administrativa'), -r.extractionHm3Year],
        [t('Availability', 'Disponibilidad'), r.availabilityHm3Year],
      ]
        .map(([label, value]) => `<div><dt>${label}</dt><dd>${number(value)}</dd></div>`)
        .join('')}</dl>${link(r.sourceUrl, '1906 · ' + r.reportYear + ' PDF')}</div>`;
  }
  function future(box, row, place) {
    const p = scenarioEvidence(storage, place.id, row.date);
    const { input, source, inputAgeDays: days } = p;
    const age =
      p.inputAgeBasis === 'minimum'
        ? t(
            `At least ${days} days old on the selected date. The measurement day is unknown.`,
            `El registro tenía al menos ${days} días en la fecha elegida. Se desconoce el día de medición.`,
          )
        : days === 0
          ? t(
              'Recorded on the selected day. The time is unknown.',
              'El registro es del día elegido. Se desconoce la hora.',
            )
          : t(
              `Days between the record and the selected date · ${days}`,
              `Días entre el registro y la fecha elegida · ${days}`,
            );
    box.innerHTML =
      explanation(
        t('A scenario or an observation?', '¿Escenario u observación?'),
        t(
          'What if the last observed volume stayed the same until 30 days after the selected date? This scenario excludes official estimates and assumes no net change in storage.',
          '¿Y si el último volumen observado se mantuviera hasta 30 días después de la fecha elegida? Este escenario excluye las estimaciones oficiales y supone que el volumen almacenado no cambia.',
        ),
        source ? link(source.url, t('Storage report', 'Reporte de volumen')) : '',
      ) +
      `<div><h3>${e(place.name)} · ${date(p.forecastOrigin, true)}</h3>${
        !input
          ? `<p>${t('No preceding observation. We cannot start a scenario here.', 'Sin un dato observado previo no podemos iniciar el escenario.')}</p>`
          : `<p>${t('Last observed', 'Última observación')} · ${date(input.date, true)} · ${number(input.value)} hm³</p><p>${age}</p>
    <output>${number(p.projectedStorage)} hm³ · ${date(p.targetDate, true)}</output><p>${t('Hypothetical volume, not a verified prediction.', 'Volumen hipotético, sin validación predictiva.')}</p>`
      }</div>`;
  }
  function render(row, place) {
    selected = row;
    area = place;
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(topic === b.dataset.topic)));
    // Each request owns its subtree, so a stale response cannot replace a newer selection.
    const box = document.createElement('div');
    box.textContent = t('Loading evidence…', 'Cargando evidencia…');
    root.replaceChildren(box);
    const run = () => (topic === 'future' ? future(box, row, place) : { rain, city, aquifer }[topic](box, row));
    Promise.resolve()
      .then(run)
      .catch(() => {
        box.textContent = t('Context unavailable. ', 'Contexto no disponible. ');
        const retry = document.createElement('button');
        retry.className = 'secondary';
        retry.textContent = t('Retry', 'Reintentar');
        retry.onclick = () => render(selected, area);
        box.append(retry);
      });
  }
  for (const b of buttons)
    b.onclick = () => {
      topic = b.dataset.topic;
      render(selected, area);
      sync();
    };
  return {
    render,
    get liters() {
      return liters;
    },
    get topic() {
      return topic;
    },
  };
}
