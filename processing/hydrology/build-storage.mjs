import { mkdir, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { areaIds, sourceFacts } from './official-facts.mjs';

export function buildStorage(generatedAt = new Date().toISOString()) {
  const observations = sourceFacts.flatMap(source => source.rows.flatMap(([date, ...values]) => values.map((value, i) => {
    const monthly = date.length === 7, estimate = source.estimatedMonths?.includes(date) ?? false;
    const flags = ['manually_transcribed_official_report'];
    if (monthly) flags.push('monthly_date_only');
    if (estimate) flags.push('official_estimate');
    if (Number.isFinite(source.reportedPercentages?.[date]?.[i])) flags.push('reported_fill_percentage_not_derived');
    if (source.evidence.access === 'official_document_indexed_text') flags.push('source_pdf_download_blocked');
    return {
      id: `${source.id}-${areaIds[i]}-${date}`, areaId: areaIds[i], variable: 'storage', date, value,
      unit: 'hm3', sourceId: source.id, quality: estimate ? 'estimated' : 'observed', granularity: monthly ? 'month' : 'day', flags,
      ...(Number.isFinite(source.reportedPercentages?.[date]?.[i]) ? { fillPercentage:source.reportedPercentages[date][i], fillPercentageUnit:'%', fillPercentageMethod:'reported_by_source_not_recalculated' } : {}),
      ...(monthly ? { periodStart: `${date}-01`, periodEnd: new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).toISOString().slice(0, 10) } : {}),
    };
  }))).sort((a, b) => a.date.localeCompare(b.date) || a.areaId.localeCompare(b.areaId));
  return {
    schemaVersion: 1, generatedAt, status: 'partial',
    sources: sourceFacts.map(({ rows, estimatedMonths, reportedPercentages, ...source }) => ({ ...source, retrievedAt: '2026-11-15', license: 'Documento público oficial; consultar términos del proveedor. No se presupone una licencia abierta.', spatialCoverage: 'Cerro Prieto, La Boca y El Cuchillo, Nuevo León, México', units: reportedPercentages ? 'hm3; reported fill %' : 'hm3', maturity: 'official_published_report' })),
    observations, layers: [],
    warnings: [
      'Cobertura parcial: informes oficiales seleccionados; no es una serie diaria continua de 2015 al presente.',
      'La descarga automática de los históricos SIH CPRNL, LBCNL y CCHNL quedó bloqueada. No se completan huecos ni se fabrican valores.',
      'Las fechas YYYY-MM identifican un mes de publicación de la observación, no un día concreto ni necesariamente una media mensual.',
      'Septiembre de 2022, agosto–septiembre de 2024 y septiembre de 2025 son estimaciones oficiales, señaladas por separado.',
      'Tres anexos estatales se transcribieron desde texto indexado del documento oficial; su descarga directa devolvió HTTP 403. Las tablas CONAGUA 2022/2023 y Alberto 2024 sí se verificaron en PDF descargado y renderizado.',
      'Volumen almacenado no equivale a volumen potable disponible. No se deriva volumen del área SAR ni se calculan porcentajes con capacidades inconsistentes.',
    ],
    coverage: { requestedStart: '2015-01-01', firstObservation: observations[0].date, lastObservation: observations.at(-1).date, dailyContinuous: false },
    reservoirCatalog: [
      { areaId: 'cerro-prieto', stationId: 'CPRNL', officialName: 'José López Portillo, N.L.', municipality: 'Linares' },
      { areaId: 'la-boca', stationId: 'LBCNL', officialName: 'Rodrigo Gómez, N.L.', municipality: 'Santiago' },
      { areaId: 'el-cuchillo', stationId: 'CCHNL', officialName: 'Cuchillo Solidaridad, N.L.', municipality: 'China' },
    ],
    catalogSource: 'https://repodatos.atdt.gob.mx/api_update/conagua/estaciones_sistema_informacion_hidrologica/presas_sih.csv',
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const directory = new URL('../../public/data/hydrology/', import.meta.url);
  await mkdir(directory, { recursive: true });
  const data = buildStorage();
  await writeFile(new URL('storage.json.tmp', directory), `${JSON.stringify(data, null, 2)}\n`);
  await rename(new URL('storage.json.tmp', directory), new URL('storage.json', directory));
  console.log(`storage.json: ${data.observations.length} observations, ${data.sources.length} official sources, status=${data.status}`);
}
