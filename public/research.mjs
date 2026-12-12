import { scenarioEvidence } from './scenario-evidence.mjs';
import { attachReplay, experiments } from './diagnostics.mjs';
import { escapeHtml as e, safeUrl } from './aqua-data.mjs';
import { loadEvidence, evidenceCSV, evidenceJSON } from './aqua-evidence.mjs';
import { getOptical } from './aqua-nasa.mjs';
import { icon } from './icons.mjs';

function link(url, text, context) {
  const label = context ? ` aria-label="${e(text)} · ${e(context)}"` : '';
  return safeUrl(url)
    ? `<a href="${e(url)}" target="_blank" rel="noopener noreferrer"${label}>${e(text)}${icon('external')}</a>`
    : e(text);
}

function labels(lang) {
  const t = (english, spanish) => (lang === 'es' ? spanish : english);
  const date = (value) =>
    new Intl.DateTimeFormat(t('en-US', 'es-MX'), {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'short',
      day: value.length === 7 ? undefined : 'numeric',
    }).format(new Date(value));
  return { t, date };
}

function observation({ radar, storage }, { t, date }) {
  const area = radar.value == null ? t('Rejected', 'Rechazada') : `${radar.value} km²`;
  const volume = storage ? `${e(storage.value)} hm³` : t('No record', 'Sin registro');
  return `<tr><th scope="row">${date(radar.date)}</th><td>${area}</td>
    <td>${volume}${storage ? `<small>${date(storage.date)}${storage.quality === 'estimated' ? t(' · estimate', ' · estimación') : ''}</small>` : ''}</td></tr>`;
}

function methods(entry, { t, date }) {
  const { radar, source, metadata, storage, storageSource, optical } = entry;
  const { algorithm, sourceProperties, spatial, validation } = metadata;
  const reference = validation?.referenceObservations?.[0];
  const iou = validation?.metrics?.iou;
  const failed = radar.quality === 'failed_quality';
  const pass = date(radar.date);
  return `<details>
    <summary>${t('Sources & method', 'Fuentes y método')} · ${pass}</summary>
    <div class="rs-links">
      ${link(source.url, t('Radar product', 'Producto radar'), pass)}
      ${link(radar.assets.radarImage, t('Radar image', 'Imagen radar'), pass)}
      ${failed ? '' : link(radar.assets.maskGeojson, 'GeoJSON', pass)}
      ${link(radar.assets.metadata, t('Metadata', 'Metadatos'), pass)}
      ${storageSource ? link(storageSource.url, t('Official report', 'Reporte oficial'), date(storage.date)) : ''}
    </div>
    ${
      storageSource?.evidence?.access === 'official_document_indexed_text'
        ? `<p>${t('The storage value was transcribed from indexed report text. The original PDF was unavailable.', 'El volumen se transcribió del texto indexado del reporte. No se pudo consultar el PDF original.')}</p>`
        : ''
    }
    <code>${e(metadata.sourceProductId)}</code>
    <dl>
      <dt>${t('Crop bounds (S, W → N, E)', 'Límites del recorte (S, O → N, E)')}</dt>
      <dd>${radar.assets.bounds.map((point) => point.map((n) => n.toFixed(5)).join(', ')).join(' → ')} · EPSG:4326</dd>
      <dt>${t('Study boundary', 'Área de estudio')}</dt><dd>${link('/data/sar/aoi/' + radar.areaId + '.geojson', 'AOI · GeoJSON', pass)}</dd>
      <dt>${t('Acquired', 'Adquisición')} (UTC)</dt><dd>${e(radar.date)}</dd>
      <dt>${t('Relative orbit', 'Órbita relativa')}</dt><dd>${e(sourceProperties['sat:relative_orbit'])} · VV · ${e(spatial.crs)}</dd>
      <dt>${t('Resolution / grid', 'Resolución / rejilla')}</dt><dd>${e(spatial.nativeResolutionMeters.join(' × '))} m / ${e(spatial.pixelSpacingMeters)} m</dd>
      <dt>${t('Valid coverage', 'Cobertura válida')}</dt><dd>${(radar.coverageFraction * 100).toFixed(1)}%</dd>
      <dt>${t('Edge-Otsu threshold', 'Umbral Edge-Otsu')}</dt><dd>${Number.isFinite(algorithm.thresholdDb) ? algorithm.thresholdDb.toFixed(3) + ' dB' : '—'}</dd>
      ${failed ? '' : `<dt>${t('Retained pixels', 'Píxeles retenidos')}</dt><dd>${algorithm.retainedPixelCount}</dd>`}
    </dl>
    <p>${
      failed
        ? t(
            'The classification failed quality checks. A missing area does not mean the lake was empty.',
            'La clasificación falló el control de calidad. Que falte el área no significa que la presa estuviera vacía.',
          )
        : t(
            'The algorithm retains the largest connected pool. It can miss smaller pools or mistake shadows for water.',
            'El algoritmo conserva el mayor cuerpo de agua conectado. Puede omitir cuerpos pequeños o confundir sombras con agua.',
          )
    }</p>
    ${
      reference && Number.isFinite(iou)
        ? `<p>${link(reference.url, 'Sentinel-2 · ' + date(reference.date))} · IoU ${iou.toFixed(3)}.
      ${t('IoU divides the area both masks label as water by the area either labels as water. Both masks are automated, so this comparison cannot establish field accuracy.', 'La IoU divide el área que ambas máscaras marcan como agua por la que marca al menos una. Las dos son automáticas y esta comparación no demuestra la precisión en campo.')}
      ${optical?.partlyCloudy ? t('Clouds obscure part of the scene.', 'Las nubes cubren parte de la escena.') : ''}</p>`
        : `<p>${t('No optical overlap score is reported for this result.', 'No se reporta una puntuación de concordancia óptica para este resultado.')}</p>`
    }
  </details>`;
}

function download(report, format, content, label) {
  const basename = [report.areaId, report.before?.radar.date.slice(0, 10), report.current.radar.date.slice(0, 10)]
    .filter(Boolean)
    .join('_');
  const mime = format === 'csv' ? 'text/csv' : 'application/json';
  return `<a class="${format === 'csv' ? 'primary' : 'secondary'}" download="${e(basename)}.${format}"
    href="data:${mime};charset=utf-8,${encodeURIComponent(content)}">${icon('download')}${label}</a>`;
}

async function landsat(section, radarDate, { t, date }, fetchImpl) {
  section.innerHTML = `<div class="rs-head"><h3>${icon('sat')}NASA · Landsat</h3>
    <button type="button" class="secondary">${t('Refresh', 'Actualizar')}</button></div>
    <p>${t('Landsat tiles covering the La Boca reference point within three days of', 'Escenas Landsat que incluyen el punto de referencia de La Boca, hasta tres días antes o después del')} ${date(radarDate)}.</p>
    <p role="status"></p><div class="rs-results"></div>`;
  const button = section.querySelector('button');
  const status = section.querySelector('[role=status]');
  const results = section.querySelector('.rs-results');

  async function update(refresh) {
    if (button.getAttribute('aria-disabled') === 'true') return;
    button.setAttribute('aria-disabled', 'true');
    const previous = status.textContent;
    status.textContent = t('Loading catalog…', 'Cargando catálogo…');
    try {
      const response = await getOptical(radarDate, { refresh, fetchImpl });
      const source =
        response.source === 'live' ? t('Live query', 'Consulta en línea') : t('Saved query', 'Consulta guardada');
      const warning = response.warning
        ? t('Could not refresh the NASA catalog. ', 'No se pudo actualizar el catálogo de la NASA. ')
        : '';
      status.textContent = `${warning}${source} · ${date(response.fetchedAt)} · ${response.fetchedAt.slice(11, 16)} UTC`;
      results.innerHTML = response.scenes.length
        ? response.scenes
            .map(
              (scene) => `
        <div class="rs-scene">${link(scene.url, scene.name)}
          <span>${date(scene.date)} · ${
            scene.cloudCover == null
              ? t('Cloud cover unknown', 'Nubosidad desconocida')
              : `${scene.cloudCover}% ${t('tile cloud cover', 'de nubes en la escena')}`
          }</span>
        </div>`,
            )
            .join('')
        : `<p>${t('No matching tiles.', 'Sin escenas coincidentes.')}</p>`;
      const record = section.ownerDocument.createElement('a');
      record.download = 'la-boca_' + response.date + '_HLSL30.json';
      record.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(response, null, 2));
      record.textContent = t('Download NASA results · JSON', 'Descargar resultados de la NASA · JSON');
      results.append(record);
      results.insertAdjacentHTML(
        'beforeend',
        `<p>${link(response.url, t('CMR query', 'Consulta CMR'))} · ${t('Catalog metadata alone cannot confirm clear skies over the water or validate the radar area.', 'Los metadatos del catálogo no confirman que la presa esté despejada ni validan el área estimada por radar.')}</p>`,
      );
    } catch {
      status.textContent = results.childElementCount
        ? t(
            'Refresh failed. Previous results retained. ',
            'Falló la actualización. Se conservan los resultados anteriores. ',
          ) + previous.replace(/^.*?(?=Saved query|Live query|Consulta guardada|Consulta en línea)/, '')
        : t('Catalog unavailable. Try refreshing.', 'Catálogo no disponible. Intenta actualizarlo.');
    } finally {
      button.setAttribute('aria-disabled', 'false');
    }
  }
  button.addEventListener('click', () => update(true));
  await update(false);
}

export async function renderResearch(container, options) {
  const { lang, name, fetchImpl = fetch } = options;
  const copy = labels(lang);
  const { t } = copy;
  // A reopened dialog gets a fresh subtree. Pending fetches can only write
  // into their own detached elements, including manual NASA refreshes.
  const panel = container.ownerDocument.createElement('div');
  panel.lang = lang;
  panel.innerHTML = `<p role="status">${t('Checking source records…', 'Verificando fuentes…')}</p>`;
  container.replaceChildren(panel);
  let report;
  try {
    report = await loadEvidence(options);
  } catch {
    panel.innerHTML = `<p role="alert">${t('Source records are incomplete or inconsistent. Downloads are unavailable.', 'Las fuentes están incompletas o no coinciden. Las descargas no están disponibles.')}</p>
      <button type="button" class="secondary">${t('Try again', 'Reintentar')}</button>`;
    panel.querySelector('button').addEventListener('click', () => renderResearch(container, options));
    return;
  }
  if (!container.contains(panel)) return;
  attachReplay(report, options);
  const entries = [report.current, report.before].filter(Boolean);
  const radarDate = report.current.radar.date;
  const scenario = options.topic === 'future' ? scenarioEvidence(options.storage, report.areaId, radarDate) : null;
  if (scenario) report.scenario = scenario;
  const citation = [
    `AquaPulse · ${name} · ${t('Experimental surface area', 'Superficie experimental')} (km²)`,
    ...entries.flatMap(({ radar, metadata, storage, storageSource }) => [
      `Copernicus Sentinel-1 RTC / Microsoft Planetary Computer, ${radar.date}. ${metadata.sourceProductId}. ${metadata.sourceItemUrl}`,
      `${Number.isFinite(radar.value) ? radar.value + ' km²' : t('Area unavailable', 'Área no disponible')} · ${radar.quality}`,
      `${metadata.algorithm.algorithm} · SHA-256 ${metadata.codeSha256}`,
      ...(storage
        ? [
            `${storageSource.provider}, ${storage.date} · ${storage.value} hm³ · ${storage.quality}. ${storageSource.url}`,
          ]
        : []),
    ]),
    ...(scenario?.input
      ? [
          `${t('Hypothetical persistence', 'Persistencia hipotética')} · ${scenario.forecastOrigin} + 30 d → ${scenario.targetDate} · ${scenario.projectedStorage} hm³`,
          `${scenario.source.provider}, ${scenario.input.date} · ${scenario.input.value} hm³ · ${scenario.input.quality}. ${scenario.source.url}`,
        ]
      : []),
    options.investigation,
  ]
    .filter(Boolean)
    .join('\n');
  if (options.investigation) report.investigation = options.investigation;
  report.citation = citation;
  const differentPlatforms =
    report.before &&
    report.before.metadata.sourceProperties.platform.toLowerCase() !==
      report.current.metadata.sourceProperties.platform.toLowerCase();
  panel.innerHTML = `<h3 id="rs-title">${icon('database')}${e(name)} · Sentinel-1</h3>
    <table aria-labelledby="rs-title"><thead><tr><th scope="col">Radar (UTC)</th>
      <th scope="col">${t('Estimated area', 'Área estimada')}</th>
      <th scope="col">${t('Official storage', 'Volumen oficial')}</th></tr></thead>
      <tbody>${entries.map((row) => observation(row, copy)).join('')}</tbody>
    </table>
    <p>${t('Radar estimates are experimental. Storage comes from the last available official record and cannot be inferred from area.', 'Las áreas por radar son experimentales. El volumen proviene del último registro oficial disponible y no se deduce del área.')}
      ${entries.some((row) => row.storageRelation === 'monthly_period') ? t('Monthly records have no exact day.', 'Los registros mensuales no indican el día.') : ''}</p>
    ${differentPlatforms ? `<p>${t('These acquisitions come from different satellites. Their area estimates have no cross-calibration.', 'Las imágenes proceden de satélites distintos. Sus áreas estimadas carecen de calibración cruzada.')}</p>` : ''}
    <div class="rs-downloads">
      ${download(report, 'csv', evidenceCSV(report), t('Data · CSV', 'Datos · CSV'))}
      ${download(report, 'json', evidenceJSON(report), t('Full record · JSON', 'Ficha completa · JSON'))}
    </div>
    ${entries.map((row) => methods(row, copy)).join('')}`;
  const cite = panel.ownerDocument.createElement('a');
  cite.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(citation);
  cite.download = report.current.radar.id + '-citation.txt';
  cite.textContent = t('Citation · TXT', 'Cita · TXT');
  cite.className = 'secondary';
  panel.querySelector('.rs-downloads').append(cite);
  experiments(panel, report, copy, options.diagnostic);
  if (report.areaId === 'la-boca' && radarDate.startsWith('2022-')) {
    const section = panel.ownerDocument.createElement('section');
    panel.append(section);
    await landsat(section, radarDate, copy, fetchImpl);
  }
}
