import { readFile, rename, writeFile } from 'node:fs/promises';
import { fetchOpticalRecord } from '../public/aqua-nasa.mjs';
import { cmrGeometry, coversPoint } from '../src/catalog.mjs';
import { RESERVOIRS } from '../src/config.mjs';

const root = new URL('../public/data/', import.meta.url);
const sar = JSON.parse(await readFile(new URL('sar/index.json', root), 'utf8'));
const dates = sar.observations.filter(o => o.areaId === 'la-boca' && o.date.startsWith('2022-'));
if (dates.length !== 3) throw new Error('Review the La Boca study dates before updating');
const records = {};
const { point } = RESERVOIRS.find(r => r.id === 'la-boca');
for (const row of dates) {
  const day = row.date.slice(0, 10);
  const { record } = await fetchOpticalRecord(day);
  if (!record.hits || !record.entries.every(e => coversPoint(cmrGeometry(e), point))) {
    throw new Error(`No verified HLS coverage for ${day}. Review before replacing the snapshot.`);
  }
  records[day] = record;
  console.log(day, records[day].hits);
}
const target = new URL('nasa/la-boca-2022.json', root);
const temp = new URL(`${target.href}.${process.pid}.tmp`);
await writeFile(temp, JSON.stringify(records, null, 2) + '\n');
await rename(temp, target);
