import { escapeHtml as e, safeUrl } from './aqua-data.mjs';

const digest = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const proportion = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
function reference(scene, metrics = scene) {
  return (
    safeUrl(scene?.sourceUrl) &&
    Number.isFinite(Date.parse(scene.date ?? scene.acquiredAt)) &&
    Number.isFinite(scene.offsetHours) &&
    Number.isFinite(scene.spacingMeters) &&
    proportion(scene.clearFraction ?? scene.usableFraction) &&
    ['iou', 'precision', 'recall', 'f1'].every((key) => proportion(metrics?.[key]))
  );
}
// Optional trials can fail independently of the original SAR record and downloads.
export function matchingTrial(replay, row) {
  if (!Array.isArray(replay?.observations) || !digest(replay.classifierSha256)) return;
  const r = replay.observations.find((x) => x?.id === row.id && x.date === row.date && x.areaKm2 === row.value);
  if (
    row.areaId !== 'la-boca' ||
    !Number.isFinite(row.value) ||
    !digest(r?.mask?.sha256) ||
    r.mask.url !== '/data/diagnostics/' + row.id + '.tif' ||
    !reference(r.agreement) ||
    !proportion(r.agreement.rerasterized?.iou) ||
    !reference(r.opticalCheck)
  )
    return;
  const keys = ['minus1DbKm2', 'plus1DbKm2', 'allPoolsKm2', 'noMedianKm2', 'blockMean20mKm2'];
  if (keys.every((k) => Number.isFinite(r.sensitivity?.[k]) && r.sensitivity[k] >= 0)) return r;
}

// Join by evidence identity before offering an alternate classification or a raster.
export function attachReplay(report, { replay, hls }) {
  for (const record of [report.current, report.before].filter(Boolean)) {
    const row = record.radar;
    const check = matchingTrial(replay, row);
    if (
      !check ||
      check.retainedPixels !== record.metadata.algorithm.retainedPixelCount ||
      replay.classifierSha256 !== record.metadata.codeSha256
    )
      continue;
    record.replay = {
      ...check,
      generatedAt: replay.generatedAt,
      classifierSha256: replay.classifierSha256,
      replaySha256: replay.replaySha256,
      aoiSha256: replay.aoiSha256,
    };
    if (hls?.radarDate === row.date && hls.radarMask?.sha256 === check.mask.sha256 && reference(hls, hls.metrics))
      record.landsat = hls;
  }
}

export function experiments(panel, report, { t, date }, open) {
  const current = report.current.replay;
  if (!current) return;
  const entries = [report.before?.replay, current].filter(Boolean);
  const box = panel.ownerDocument.createElement('details');
  box.className = 'experiment';
  const variants = [
    ['', t('Published settings', 'Configuración publicada')],
    ['minus1DbKm2', t('Threshold −1 dB', 'Umbral −1 dB')],
    ['plus1DbKm2', t('Threshold +1 dB', 'Umbral +1 dB')],
    ['allPoolsKm2', t('All candidate patches (≥9 pixels)', 'Todas las zonas candidatas (≥9 píxeles)')],
    ['noMedianKm2', t('No median filter', 'Sin filtro de mediana')],
    ['blockMean20mKm2', t('20 m block mean', 'Promedio en bloques de 20 m')],
  ];
  const optical = current.opticalCheck;
  const archived = current.agreement;
  const landsat = report.current.landsat;
  const references = [
    ['Sentinel-2B · SCL', archived, archived, archived.date, archived.clearFraction],
    ['Sentinel-2A · B03 > B08', optical, optical, optical.date, optical.usableFraction],
  ];
  if (landsat)
    references.push([
      'Landsat 9 · HLS NDWI > 0',
      landsat,
      landsat.metrics,
      landsat.acquiredAt,
      landsat.usableFraction,
    ]);
  box.innerHTML = `<summary>${t('Test the threshold & check agreement', 'Probar el umbral y revisar la concordancia')}</summary>
  <p>${t('The threshold decides which dark pixels may be water. Apply one change at a time to the same radar observations.', 'El umbral decide qué píxeles oscuros podrían ser agua. Cambia un parámetro a la vez para las mismas observaciones.')}</p>
  <label>${t('Calculation', 'Cálculo')} <select>${variants.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
  <div class="trial-output" role="status"></div>
  <p>${t('These are sensitivity tests, not confidence bounds. The map and measurement exports retain the published settings.', 'Son pruebas de sensibilidad, no intervalos de confianza. El mapa y las mediciones exportadas conservan la configuración publicada.')}</p>
  <div class="rs-links">${entries.map((r) => `<a href="${e(r.mask.url)}" download>GeoTIFF · ${date(r.date)}</a>`).join('')}
    <a href="/data/diagnostics/la-boca-2022.json" download>${t('Trials', 'Ensayos')} · JSON</a></div>
  <p>${t('10 m grid · EPSG:32614 · 1 retained water, 0 other eligible pixels, 255 excluded.', 'Rejilla de 10 m · EPSG:32614 · 1 agua retenida, 0 otros píxeles evaluados, 255 excluidos.')}</p>
  <p>${t('In QGIS, count pixels equal to 1 and multiply by 0.0001 km². The 10 m spacing is finer than the radar resolution. Four decimals preserve cell counts, without implying that accuracy at the shoreline.', 'En QGIS, cuenta los píxeles con valor 1 y multiplica por 0.0001 km². La rejilla de 10 m es más fina que la resolución del radar. Los cuatro decimales conservan el conteo de celdas y no representan la precisión de la orilla.')}</p>
  <h4>${t('Optical checks · published radar mask only', 'Comparaciones ópticas · solo máscara de radar publicada')} · ${date(current.date)}</h4>
  ${references
    .filter(([, r, m]) => Number.isFinite(m?.iou))
    .map(
      ([name, r, m, when, coverage]) => `<div class="check-row">
    <a target="_blank" rel="noopener noreferrer" href="${e(r.sourceUrl)}">${name} ↗</a>
    <p>${date(when)} · ${r.offsetHours > 0 ? '+' : ''}${r.offsetHours.toFixed(1)} h · ${r.spacingMeters} m · ${(coverage * 100).toFixed(1)}% ${t('usable', 'utilizable')}</p>
    <div>IoU ${m.iou.toFixed(3)} · ${t('Precision', 'Precisión')} ${m.precision.toFixed(3)} · ${t('Recall', 'Exhaustividad')} ${m.recall.toFixed(3)} · F1 ${m.f1.toFixed(3)}</div>
  </div>`,
    )
    .join('')}
  <p>${t('IoU measures overlap divided by combined area. Precision measures the share of radar water that matches the optical map. Recall reverses the comparison. F1 balances both.', 'IoU mide la intersección dividida por la unión de las áreas. La precisión mide la proporción del agua detectada por radar que también aparece en la imagen óptica. La exhaustividad invierte la comparación. F1 combina ambas.')}</p>
  <p>${t('Sentinel-2B informed the original method. Rebuilding its grid gives IoU', 'Sentinel-2B influyó en el método inicial. Al reconstruir su rejilla se obtiene una IoU de')} ${archived.rerasterized.iou.toFixed(3)}. ${t('Different dates, clouds, shadows, grid alignment and resolution can change scores. None of these automated checks is field validation.', 'Las fechas, nubes, sombras, alineación y resolución afectan los resultados. Ninguna comparación automática valida el método en campo.')}</p>
  ${landsat ? `<a download href="/data/nasa/hls-july.json">Landsat 9 · ${t('Pixel comparison', 'Comparación de píxeles')} · JSON</a>` : ''}`;
  panel.querySelector('.rs-downloads').after(box);
  const select = box.querySelector('select');
  function update() {
    const values = entries.map((r) => (select.value ? r.sensitivity[select.value] : r.areaKm2));
    const change = values.length === 2 && values[0] > 0 ? 100 * (values[1] / values[0] - 1) : null;
    box.querySelector('.trial-output').innerHTML =
      entries.map((r, i) => `<div>${date(r.date)}<strong>${values[i].toFixed(4)} km²</strong></div>`).join('') +
      (change === null
        ? ''
        : `<div>${t('Change', 'Cambio')}<strong>${change > 0 ? '+' : ''}${change.toFixed(1)}%</strong></div>`);
  }
  select.onchange = update;
  update();
  if (open) {
    box.open = true;
    select.focus({ preventScroll: true });
    box.querySelector('summary').scrollIntoView({ block: 'start' });
  }
}
