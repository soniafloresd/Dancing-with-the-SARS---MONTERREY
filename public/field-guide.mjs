import { radarAt } from './aqua-temporal.mjs';

const dates = ['2022-01-09', '2022-07-20', '2022-11-17'];

// Use one frame for all three outlines. Stretching each to fit its own box
// would make the smaller July pool look as large as the November one.
async function loadOutlines(rows, fetchFile) {
  const [[south, west], [north, east]] = rows[0].assets.bounds;
  const scale = 100 / (north - south);
  const xScale = scale * Math.cos(((north + south) * Math.PI) / 360);
  const center = (west + east) / 2;
  return Promise.all(
    rows.map(async (row, i) => {
      const url = row.assets.maskGeojson;
      if (url !== `/data/sar/la-boca-s1-${dates[i]}/water.geojson`) throw Error('Unexpected mask');
      const response = await fetchFile(url);
      if (!response.ok) throw Error('Missing mask');
      const { features } = await response.json();
      const { geometry, properties } = features[0];
      if (features.length !== 1 || geometry.type !== 'Polygon' || properties.quality !== row.quality)
        throw Error('Unexpected outline');
      return geometry.coordinates
        .map(
          (ring) =>
            'M' +
            ring
              .map(([lon, lat]) => {
                const x = 50 + (lon - center) * xScale,
                  y = (north - lat) * scale;
                if (!Number.isFinite(x + y)) throw Error('Invalid coordinates');
                return `${x.toFixed(2)} ${y.toFixed(2)}`;
              })
              .join('L') +
            'Z',
        )
        .join('');
    }),
  );
}

// All image paths come from the same local records as the main map.
function localImage(url) {
  return typeof url === 'string' && /^\/data\/[\w/-]+\.(?:webp|png)$/.test(url) ? url : '';
}

export function createGuide(container, { sar, storage, optical, replay, onExplore }) {
  const rows = dates.map((date) => radarAt(sar?.observations ?? [], 'la-boca', date));
  const volume = storage?.observations?.find(
    (row) =>
      row.areaId === 'la-boca' &&
      row.variable === 'storage' &&
      row.date === dates[0] &&
      row.unit === 'hm3' &&
      row.quality === 'observed' &&
      Number.isFinite(row.value),
  );
  const rejected = radarAt(sar?.observations ?? [], 'cerro-prieto', dates[1]);
  const scenes = dates.map((day) =>
    optical?.layers?.find(
      (layer) =>
        layer.areaId === 'la-boca' &&
        layer.radarDay === day &&
        localImage(layer.url) &&
        Number.isFinite(Date.parse(layer.date)),
    ),
  );
  const answers = [];
  let step = 0,
    image = 0,
    draft = '',
    outlines;

  function render(lang) {
    const t = (en, es) => (lang === 'es' ? es : en);
    const dateLabel = (date, full = false) =>
      new Intl.DateTimeFormat(t('en-US', 'es-MX'), {
        month: full ? 'long' : 'short',
        day: 'numeric',
        year: full ? 'numeric' : undefined,
        timeZone: 'UTC',
      }).format(new Date(date));
    const usable = rows.every(
      (row) =>
        row?.unit === 'km2' &&
        Number.isFinite(row.value) &&
        ['processed_unvalidated', 'validated'].includes(row.quality),
    );
    if (!usable || !volume || rejected?.quality !== 'failed_quality' || rejected.value !== null) {
      container.textContent = t(
        'The 2022 records for this lesson are unavailable.',
        'No están disponibles los registros de 2022 para esta actividad.',
      );
      return;
    }

    const [jan, jul, nov] = rows.map((row) => row.value);
    const area = (value) => `${value.toFixed(2)} km²`;
    const drop = Math.round((100 * (jan - jul)) / jan);
    const [janTrial, julTrial] = dates
      .slice(0, 2)
      .map(
        (day) =>
          replay?.observations?.find(
            (r) => r?.date?.slice?.(0, 10) === day && r.areaKm2 === rows[dates.indexOf(day)].value,
          )?.sensitivity,
      );
    const testsAgree = ['minus1DbKm2', 'plus1DbKm2'].every(
      (key) =>
        Number.isFinite(janTrial?.[key]) && Number.isFinite(julTrial?.[key]) && janTrial[key] > julTrial[key],
    );
    const sensitivity = testsAgree
      ? t(
          'The percentage depends on the rule used to detect water. July still came out smaller than January when we raised or lowered the radar threshold by 1 dB.',
          'El porcentaje depende de la regla para detectar agua. Al subir o bajar el umbral del radar en 1 dB, la superficie de julio siguió siendo menor que la de enero.',
        )
      : t(
          'The percentage depends on how we identify water in the radar image.',
          'El porcentaje depende de cómo identificamos el agua en la imagen de radar.',
        );
    const startImage = scenes[0]?.url ?? localImage(rows[0].assets?.radarImage);
    const unavailable = t('Image unavailable', 'Imagen no disponible');
    const imageModes = [t('Outlines', 'Contornos'), 'Radar'];
    if (scenes.every(Boolean)) imageModes.push(t('True color', 'Color natural'));
    const predictions = [t('Smaller', 'Menor'), t('Similar', 'Similar'), t('Larger', 'Mayor')];
    const guess =
      answers[0] === undefined
        ? ''
        : t(
            `You predicted “${predictions[answers[0]]}” for November relative to January. `,
            `Tu predicción para noviembre respecto a enero fue «${predictions[answers[0]]}». `,
          );
    const lessons = [
      {
        phase: t('Predict', 'Predecir'),
        place: 'La Boca · 2022',
        question: t(
          'By November, how much ground will the water cover?',
          '¿Qué superficie cubrirá el agua en noviembre?',
        ),
        hint: t(
          'Start with January. After the summer drought, do you expect a smaller, similar or larger surface by November? Think of a reason.',
          'Empieza en enero. Tras la sequía de verano, ¿esperas que en noviembre la superficie sea menor, similar o mayor que en enero? Piensa en una razón.',
        ),
        evidence: startImage
          ? `<figure class="fg-start">
          <img src="${startImage}" alt="${t('La Boca reservoir in January, before the summer drought', 'Presa La Boca en enero, antes de la sequía de verano')}">
          <figcaption>${scenes[0] ? 'Sentinel-2' : 'Sentinel-1'} · ${dateLabel(scenes[0]?.date ?? dates[0], true)}</figcaption>
        </figure>`
          : '',
        choices: predictions,
      },
      {
        phase: t('Observe', 'Observar'),
        place: 'La Boca · 2022',
        question: t('When did water cover the smallest area?', '¿Cuándo cubría el agua menos superficie?'),
        hint: t(
          'Compare the three shapes. Switch to Radar to see how the sensor recorded the shoreline.',
          'Compara las tres formas. Elige Radar para ver cómo registró la orilla el sensor.',
        ),
        evidence: `<div class="fg-modes" role="group" aria-label="${t('Compare images', 'Comparar imágenes')}">
          ${imageModes.map((label, i) => `<button type="button" data-image="${i}">${label}</button>`).join('')}
        </div>`,
        choices: rows.map(
          ({ value }, i) => `<span>${dateLabel(dates[i])}</span>
          <span class="fg-plot"></span><strong>${area(value)}</strong>`,
        ),
        correct: 1,
        success: t(
          `In July the estimated area was about ${drop}% smaller than in January. November exceeded January. ${sensitivity}`,
          `En julio la superficie estimada fue cerca de un ${drop}% menor que en enero. En noviembre ya superaba la de enero. ${sensitivity}`,
        ),
        retry: t(
          'Look at the numbers in km². Which one is below 1?',
          'Compara las cifras en km². ¿Cuál es menor que 1?',
        ),
      },
      {
        phase: t('Interpret', 'Interpretar'),
        place: `La Boca · ${dateLabel(dates[0], true)}`,
        question: t(
          'Which number tells you how much water La Boca held?',
          '¿Qué cifra indica cuánta agua almacenaba La Boca?',
        ),
        hint: t(
          'Two sources describe the same day. Imagine two pools with the same surface but different depths.',
          'Dos fuentes describen el mismo día. Imagina dos albercas con la misma superficie y distinta profundidad.',
        ),
        choices: [
          `<span>${t('Sentinel-1 radar', 'Radar Sentinel-1')}</span><strong>${area(jan)}</strong>`,
          `<span>CONAGUA / SADM</span><strong>${volume.value.toFixed(2)} hm³</strong>`,
        ],
        correct: 1,
        success: t(
          `The official volume was ${volume.value} million cubic meters. The radar estimate describes how much ground the water covered.`,
          `El volumen oficial fue de ${volume.value} millones de metros cúbicos. El radar estima qué superficie cubría el agua.`,
        ),
        retry: t(
          'Square kilometers measure area. To find volume, look for cubic units.',
          'Los kilómetros cuadrados miden superficie. Para conocer el volumen, busca unidades cúbicas.',
        ),
      },
      {
        phase: t('Apply', 'Aplicar'),
        place: `Cerro Prieto · ${dateLabel(dates[1], true)}`,
        question: t('What should you report for Cerro Prieto?', '¿Qué reportarías para Cerro Prieto?'),
        hint: t(
          'On the same pass, the radar signals at Cerro Prieto did not separate land from water reliably.',
          'En la misma pasada, el radar no pudo distinguir con suficiente confianza la tierra del agua en Cerro Prieto.',
        ),
        evidence: `<dl><div><dt>La Boca</dt><dd>${area(jul)}</dd></div>
          <div><dt>Cerro Prieto</dt><dd>${t('Failed quality check', 'No pasó el control de calidad')}</dd></div></dl>`,
        choices: [
          t('No reliable area estimate', 'Sin estimación confiable de la superficie'),
          t('0 km² of open water', '0 km² de agua superficial'),
        ],
        correct: 0,
        success: t(
          'A failed check leaves a gap. To see whether the reservoir was dry, you would need another observation.',
          'Si falla el control, falta un dato. Para saber si la presa estaba seca, necesitarías otra observación.',
        ),
        retry: t(
          'Zero would mean the reservoir was dry. Does an uncertain boundary prove that?',
          'Cero significaría que la presa estaba seca. ¿Una orilla difícil de distinguir demuestra eso?',
        ),
      },
      {
        phase: t('Explain', 'Explicar'),
        place: 'La Boca · 2022',
        question: t('How would you describe the recovery?', '¿Cómo explicarías la recuperación?'),
        hint:
          guess +
          t(
            'Use two radar dates, the areas and one limit of the evidence.',
            'Usa dos fechas de radar, sus superficies y una limitación de los datos.',
          ),
        evidence: `<dl class="fg-review">${rows.map((row) => `<div><dt>${dateLabel(row.date)}</dt><dd>${area(row.value)}</dd></div>`).join('')}</dl>
          <label class="fg-draft">${t('Your conclusion (optional)', 'Tu conclusión (opcional)')}
            <textarea rows="3" data-notes maxlength="1000"></textarea></label>
          <p class="fg-privacy">${t('Private draft. Reloading or starting over clears it.', 'Borrador privado. Se borra al recargar o reiniciar.')}</p>
          <p class="fg-question">${t('Which claim fits the evidence?', '¿Qué afirmación respaldan los datos?')}</p>`,
        choices: [
          t('The lake refilled completely.', 'La presa se llenó por completo.'),
          t('The visible water area grew after July.', 'La superficie visible aumentó después de julio.'),
        ],
        correct: 1,
        success: t(
          `One example: “Between July 20 and November 17 the estimated area grew from ${area(jul)} to ${area(nov)}. Radar can miss small pools. We still need a volume report to judge storage.” Check your draft against these points.`,
          `Un ejemplo: «Entre el 20 de julio y el 17 de noviembre, la superficie estimada pasó de ${area(jul)} a ${area(nov)}. El radar puede omitir zonas aisladas. Falta un reporte de volumen para evaluar el almacenamiento». Revisa tu borrador con estos criterios.`,
        ),
        retry: t(
          'The area increased. To know how full the reservoir was, we would also need the volume and capacity.',
          'La superficie aumentó. Para saber qué tan llena estaba la presa también necesitaríamos el volumen y su capacidad.',
        ),
      },
    ];
    const lesson = lessons[step];
    const isLast = step === lessons.length - 1;
    container.innerHTML = `<div class="field-guide" lang="${t('en', 'es-MX')}">
      <div class="fg-progress">${t(`Step ${step + 1} of ${lessons.length}`, `Paso ${step + 1} de ${lessons.length}`)} · ${lesson.phase}
        <span aria-hidden="true">${lessons.map((_, i) => `<i class="${i <= step ? 'fg-filled' : ''}"></i>`).join('')}</span>
      </div>
      <p class="fg-place">${lesson.place}</p>
      <h3 tabindex="-1">${lesson.question}</h3>
      <p>${lesson.hint}</p>
      ${lesson.evidence ?? ''}
      <div class="fg-choices fg-step-${step + 1}">
        ${lesson.choices.map((choice, i) => `<button type="button" data-answer="${i}" aria-pressed="false">${choice}</button>`).join('')}
      </div>
      ${step === 1 ? '<p class="fg-caption" aria-live="polite"></p>' : ''}
      <p class="fg-feedback" role="status"></p>
      <div class="fg-nav">
        ${step ? `<button type="button" class="secondary" data-back>${t('Back', 'Atrás')}</button>` : ''}
        ${
          isLast
            ? `<button type="button" data-restart>${t('Start over', 'Reiniciar')}</button>`
            : `<button type="button" data-map>${t('View on map', 'Ver en el mapa')}</button>`
        }
        <button type="button" class="primary" data-next>${isLast ? t('Explore Cerro Prieto', 'Explorar Cerro Prieto') : t('Next', 'Siguiente')}</button>
      </div>
    </div>`;
    function fallback(img) {
      img.addEventListener('error', () => img.replaceWith(unavailable), { once: true });
    }
    const cover = container.querySelector('.fg-start img');
    if (cover) fallback(cover);
    if (step === 1) {
      const plots = container.querySelectorAll('.fg-plot');
      const modes = container.querySelectorAll('[data-image]');
      const caption = container.querySelector('.fg-caption');
      const shapes = [
        t('Broad dark pool', 'Zona oscura ancha'),
        t('Narrow, branching pool', 'Zona angosta con ramificaciones'),
        t('Broad pool extending farther south', 'Zona ancha que se extiende más al sur'),
      ];
      function showImages(mode) {
        image = mode;
        modes.forEach((button, i) => button.setAttribute('aria-pressed', String(mode === i)));
        caption.textContent = [
          t(
            'Same scale · Sentinel-1 estimates of the main pool. Smaller pools can be missed.',
            'Misma escala · Estimaciones de Sentinel-1 del cuerpo principal. Pueden faltar zonas aisladas.',
          ),
          t(
            'Sentinel-1 radar · Calm water looks dark. Shadows can look similar.',
            'Radar Sentinel-1 · El agua en calma suele verse oscura. Las sombras pueden parecerse.',
          ),
          t(
            'Sentinel-2 photos have their own dates. Clouds obscure part of November. The values below the photos come from radar.',
            'Las imágenes Sentinel-2 tienen su propia fecha. Hay nubes en noviembre. Las cifras debajo de las fotos provienen del radar.',
          ),
        ][mode];
        plots.forEach((plot, i) => {
          if (!mode) {
            plot.innerHTML = `<i style="height:${(100 * rows[i].value) / Math.max(jan, jul, nov)}%"></i>`;
            return;
          }
          const url = mode === 1 ? localImage(rows[i].assets.radarImage) : scenes[i].url;
          if (!url) {
            plot.textContent = unavailable;
            return;
          }
          const photo = container.ownerDocument.createElement('img');
          photo.alt = mode === 1 ? shapes[i] : t('Optical view of La Boca', 'Vista óptica de La Boca');
          fallback(photo);
          photo.src = url;
          plot.replaceChildren(photo);
          if (mode === 2) {
            const stamp = container.ownerDocument.createElement('span');
            stamp.className = 'fg-stamp';
            stamp.textContent = dateLabel(scenes[i].date);
            plot.append(stamp);
          }
        });
        if (mode) return;
        // Keep proportional bars for the entire comparison if any outline is missing.
        outlines ??= loadOutlines(rows, (url) => container.ownerDocument.defaultView.fetch(url)).catch(() => null);
        outlines.then((paths) => {
          if (image !== 0) return;
          paths?.forEach((path, i) => {
            plots[i].innerHTML =
              `<svg viewBox="0 0 100 100" focusable="false" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${path}"/></svg>`;
          });
        });
      }
      modes.forEach((button, i) => button.addEventListener('click', () => showImages(i)));
      showImages(image);
    }
    const notes = container.querySelector('[data-notes]');
    if (notes) {
      notes.value = draft;
      notes.addEventListener('input', () => {
        draft = notes.value;
      });
    }
    const choices = container.querySelectorAll('[data-answer]');
    const feedback = container.querySelector('.fg-feedback');
    function answer(index) {
      answers[step] = index;
      const correct = !step || index === lesson.correct;
      choices.forEach((button, i) => button.setAttribute('aria-pressed', String(index === i)));
      feedback.classList.toggle('fg-success', correct);
      feedback.textContent = !step
        ? t(
            'Prediction saved. Compare it with the three dates next.',
            'Predicción guardada. Compárala con las tres fechas en el siguiente paso.',
          )
        : correct
          ? t('Correct! ', '¡Correcto! ') + lesson.success
          : t('Try again. ', 'Inténtalo de nuevo. ') + lesson.retry;
    }
    choices.forEach((button, i) => button.addEventListener('click', () => answer(i)));
    if (answers[step] !== undefined) answer(answers[step]);
    function move(index) {
      step = index;
      render(lang);
      container.querySelector('h3').focus();
    }
    container.querySelector('[data-back]')?.addEventListener('click', () => move(step - 1));
    container.querySelector('[data-restart]')?.addEventListener('click', () => {
      answers.length = 0;
      image = 0;
      draft = '';
      move(0);
    });
    container.querySelector('[data-map]')?.addEventListener('click', () => {
      if (step === 3) onExplore('cerro-prieto', dates[1]);
      else onExplore('la-boca', dates[step === 1 ? (answers[1] ?? 1) : 0]);
    });
    container
      .querySelector('[data-next]')
      .addEventListener('click', () => (isLast ? onExplore('cerro-prieto', dates[1]) : move(step + 1)));
  }
  return { render };
}
