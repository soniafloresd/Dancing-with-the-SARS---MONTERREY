import { radarAt } from './aqua-temporal.mjs';

const dates = ['2022-01-09', '2022-07-20', '2022-11-17'];

// Use one frame for all three outlines. Stretching each to fit its own box
// would make the smaller July pool look as large as the November one.
async function loadOutlines(rows, fetchFile) {
  const [[south, west], [north, east]] = rows[0].assets.bounds;
  const scale = 100 / (north - south);
  const xScale = scale * Math.cos((north + south) * Math.PI / 360);
  const center = (west + east) / 2;
  return Promise.all(rows.map(async (row, i) => {
    const url = row.assets.maskGeojson;
    if (url !== `/data/sar/la-boca-s1-${dates[i]}/water.geojson`) throw Error('Unexpected mask');
    const response = await fetchFile(url);
    if (!response.ok) throw Error('Missing mask');
    const { features } = await response.json();
    const { geometry, properties } = features[0];
    if (features.length !== 1 || geometry.type !== 'Polygon' || properties.quality !== row.quality) throw Error('Unexpected outline');
    return geometry.coordinates.map(ring => 'M' + ring.map(([lon, lat]) => {
      const x = 50 + (lon - center) * xScale, y = (north - lat) * scale;
      if (!Number.isFinite(x + y)) throw Error('Invalid coordinates');
      return `${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join('L') + 'Z').join('');
  }));
}

export function createGuide(container, { sar, storage, onExplore }) {
  const rows = dates.map(date => radarAt(sar?.observations ?? [], 'la-boca', date));
  const volume = storage?.observations?.find(row => row.areaId === 'la-boca' && row.variable === 'storage' &&
    row.date === dates[0] && row.unit === 'hm3' && row.quality === 'observed' && Number.isFinite(row.value));
  const rejected = radarAt(sar?.observations ?? [], 'cerro-prieto', dates[1]);
  const answers = [];
  let step = 0, outlines;

  function render(lang) {
    const t = (en, es) => lang === 'es' ? es : en;
    const dateLabel = (date, full = false) => new Intl.DateTimeFormat(t('en-US', 'es-MX'), {
      month: full ? 'long' : 'short', day: 'numeric', year: full ? 'numeric' : undefined, timeZone: 'UTC',
    }).format(new Date(date));
    const usable = rows.every(row => row?.unit === 'km2' && Number.isFinite(row.value) &&
      ['processed_unvalidated', 'validated'].includes(row.quality));
    if (!usable || !volume || rejected?.quality !== 'failed_quality' || rejected.value !== null) {
      container.textContent = t('The 2022 records for this lesson are unavailable.', 'No están disponibles los registros de 2022 para esta actividad.');
      return;
    }

    const [jan, jul, nov] = rows.map(row => row.value);
    const area = value => `${value.toFixed(2)} km²`;
    const drop = Math.round(100 * (jan - jul) / jan);
    const lessons = [
      {
        place: 'La Boca · 2022',
        question: t('On which date did water cover the smallest area?', '¿Qué día cubría el agua menos superficie?'),
        hint: t('Calm water often looks dark to Sentinel-1 radar. Here we show the estimated area of the main pool in blue. Choose a date.',
          'El agua en calma suele verse oscura en el radar Sentinel-1. Aquí pintamos de azul la superficie estimada del cuerpo de agua principal. Elige una fecha.'),
        choices: rows.map(({ value }, i) => `<span>${dateLabel(dates[i])}</span>
          <span class="fg-plot" aria-hidden="true"><i style="height:${100 * value / Math.max(jan, jul, nov)}%"></i></span>
          <strong>${area(value)}</strong>`),
        correct: 1,
        success: t(`In July the estimated area was about ${drop}% smaller than in January. By November it was larger than in January.`,
          `En julio la superficie estimada fue cerca de un ${drop}% menor que en enero. En noviembre ya superaba la de enero.`),
        retry: t('Look at the numbers in km². Which one is below 1?', 'Compara las cifras en km². ¿Cuál es menor que 1?'),
      },
      {
        place: `La Boca · ${dateLabel(dates[0], true)}`,
        question: t('Which number tells you how much water La Boca held?', '¿Qué cifra indica cuánta agua almacenaba La Boca?'),
        hint: t('Two sources describe the same day. Imagine two pools with the same surface but different depths.',
          'Dos fuentes describen el mismo día. Imagina dos albercas con la misma superficie y distinta profundidad.'),
        choices: [
          `<span>${t('Sentinel-1 radar', 'Radar Sentinel-1')}</span><strong>${area(jan)}</strong>`,
          `<span>CONAGUA / SADM</span><strong>${volume.value.toFixed(2)} hm³</strong>`,
        ],
        correct: 1,
        success: t(`The official volume was ${volume.value} million cubic meters. The radar estimate describes how much ground the water covered.`,
          `El volumen oficial fue de ${volume.value} millones de metros cúbicos. El radar estima qué superficie cubría el agua.`),
        retry: t('Square kilometers measure area. To find volume, look for cubic units.', 'Los kilómetros cuadrados miden superficie. Para conocer el volumen, busca unidades cúbicas.'),
      },
      {
        place: `Cerro Prieto · ${dateLabel(dates[1], true)}`,
        question: t('What should you report for Cerro Prieto?', '¿Qué reportarías para Cerro Prieto?'),
        hint: t('On the same pass, the radar signals from land and water at Cerro Prieto were too similar to tell them apart.',
          'En la misma pasada, las señales de radar de la tierra y el agua en Cerro Prieto eran demasiado parecidas para distinguirlas.'),
        evidence: `<dl><div><dt>La Boca</dt><dd>${area(jul)}</dd></div>
          <div><dt>Cerro Prieto</dt><dd>${t('Failed quality check', 'No pasó el control de calidad')}</dd></div></dl>`,
        choices: [t('No reliable area estimate', 'Sin estimación confiable de la superficie'), t('0 km² of open water', '0 km² de agua superficial')],
        correct: 0,
        success: t('A failed check leaves a gap. To see whether the reservoir was dry, you would need another observation.',
          'Si falla el control, falta un dato. Para saber si la presa estaba seca, necesitarías otra observación.'),
        retry: t('Zero would mean the reservoir was dry. Does a blurry boundary prove that?', 'Cero significaría que la presa estaba seca. ¿Una orilla difícil de distinguir demuestra eso?'),
      },
    ];
    const lesson = lessons[step];
    const isLast = step === lessons.length - 1;
    container.innerHTML = `<div class="field-guide" lang="${t('en', 'es')}">
      <div class="fg-progress">${t(`Step ${step + 1} of 3`, `Paso ${step + 1} de 3`)}
        <span aria-hidden="true">${lessons.map((_, i) => `<i class="${i <= step ? 'fg-filled' : ''}"></i>`).join('')}</span>
      </div>
      <p class="fg-place">${lesson.place}</p>
      <h3 tabindex="-1">${lesson.question}</h3>
      <p>${lesson.hint}</p>
      ${lesson.evidence ?? ''}
      <div class="fg-choices fg-step-${step + 1}">
        ${lesson.choices.map((choice, i) => `<button type="button" data-answer="${i}" aria-pressed="false">${choice}</button>`).join('')}
      </div>
      ${step === 0 ? `<p class="fg-caption">${t('Same scale · Experimental estimates', 'Misma escala · Estimaciones experimentales')}</p>` : ''}
      <p class="fg-feedback" role="status"></p>
      <div class="fg-nav">
        ${step ? `<button type="button" class="secondary" data-back>${t('Back', 'Atrás')}</button>` : ''}
        ${isLast ? `<button type="button" data-restart>${t('Start over', 'Reiniciar')}</button>` :
          `<button type="button" data-map>${t('View on map', 'Ver en el mapa')}</button>`}
        <button type="button" class="primary" data-next>${isLast ? t('Explore Cerro Prieto', 'Explorar Cerro Prieto') : t('Next', 'Siguiente')}</button>
      </div>
    </div>`;

    if (!step) {
      const plots = container.querySelectorAll('.fg-plot');
      // Keep proportional bars for the whole comparison if any outline is missing.
      outlines ??= loadOutlines(rows, url => container.ownerDocument.defaultView.fetch(url)).catch(() => null);
      outlines.then(paths => paths?.forEach((path, i) => {
        plots[i].innerHTML = `<svg viewBox="0 0 100 100" focusable="false"><path fill="currentColor" fill-rule="evenodd" d="${path}"/></svg>`;
      }));
    }
    const choices = container.querySelectorAll('[data-answer]');
    const feedback = container.querySelector('.fg-feedback');
    function answer(index) {
      answers[step] = index;
      const correct = index === lesson.correct;
      choices.forEach((button, i) => button.setAttribute('aria-pressed', String(index === i)));
      feedback.classList.toggle('fg-success', correct);
      feedback.textContent = correct ? t('Correct! ', '¡Correcto! ') + lesson.success : t('Try again. ', 'Inténtalo de nuevo. ') + lesson.retry;
    }
    choices.forEach((button, i) => button.addEventListener('click', () => answer(i)));
    if (answers[step] !== undefined) answer(answers[step]);
    function move(index) {
      step = index;
      render(lang);
      container.querySelector('h3').focus();
    }
    container.querySelector('[data-back]')?.addEventListener('click', () => move(step - 1));
    container.querySelector('[data-restart]')?.addEventListener('click', () => { answers.length = 0; move(0); });
    container.querySelector('[data-map]')?.addEventListener('click', () => onExplore('la-boca', dates[step ? 0 : answers[0] ?? 1]));
    container.querySelector('[data-next]').addEventListener('click', () => isLast ? onExplore('cerro-prieto', dates[1]) : move(step + 1));
  }
  return { render };
}
