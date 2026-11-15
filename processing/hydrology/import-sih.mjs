import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { normalizeStorageCsv } from './normalize.mjs';

const stations = { 'cerro-prieto': 'CPRNL', 'la-boca': 'LBCNL', 'el-cuchillo': 'CCHNL' };

export async function importSih(options) {
  const { file, area, unit, 'date-column': dateColumn, 'value-column': valueColumn } = options;
  if (!file || !stations[area] || !dateColumn || !valueColumn || !unit) throw Error('Required: --file --area --date-column --value-column --unit. Inspect the actual CSV header and units first.');
  const bytes = await readFile(file), sourceId = `conagua-sih-${stations[area].toLowerCase()}`;
  const observations = normalizeStorageCsv(bytes.toString('utf8'), {
    areaId: area, sourceId, dateColumn, valueColumn, unit,
    delimiter: { comma: ',', semicolon: ';', tab: '\t' }[options.delimiter ?? 'comma'] ?? options.delimiter,
    decimal: options.decimal === 'comma' ? ',' : '.', headerRow: Number(options['header-row'] ?? 0),
  });
  if (!observations.length) throw Error('CSV has no observations; no output written.');
  const now = new Date().toISOString();
  const result = {
    schemaVersion: 1, generatedAt: now, status: 'partial',
    sources: [{
      id: sourceId, title: `CONAGUA SIH — ${stations[area]}`, provider: 'CONAGUA, Sistema de Información Hidrológica',
      url: `https://sih.conagua.gob.mx/basedatos/Presas/${stations[area]}.csv`, retrievedAt: now,
      license: 'Datos publicados por CONAGUA; consultar términos de la fuente.',
      spatialCoverage: area, temporalResolution: 'day', units: 'hm3',
      sha256: createHash('sha256').update(bytes).digest('hex'),
      method: `CSV local importado con columnas explícitas ${dateColumn} y ${valueColumn}; unidad de origen ${unit}. Sin interpolación.`,
      importConfiguration: { dateColumn, valueColumn, unit, delimiter: options.delimiter ?? 'comma', decimal: options.decimal ?? 'dot', headerRow: Number(options['header-row'] ?? 0) },
    }], observations, layers: [],
    warnings: ['Importación de una presa. Comprobar cobertura, fecha de descarga original y posibles correcciones de SIH antes de integrar con otras fuentes. Los valores ausentes permanecen nulos.'],
  };
  const destination = new URL(`../../public/data/hydrology/storage-sih-${area}.json`, import.meta.url);
  await mkdir(new URL('.', destination), { recursive: true });
  await writeFile(destination, `${JSON.stringify(result, null, 2)}\n`);
  return { path: fileURLToPath(destination), observations: observations.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = ['file', 'area', 'date-column', 'value-column', 'unit', 'header-row', 'delimiter', 'decimal'];
  const { values } = parseArgs({ options: Object.fromEntries(names.map(key => [key, { type: 'string' }])) });
  console.log(await importSih(values));
}
