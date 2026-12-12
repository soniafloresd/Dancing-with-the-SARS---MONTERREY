import { readFile, rename, writeFile } from 'node:fs/promises';
import { fetchPrecipitationRecord } from '../public/precipitation.mjs';

const root = new URL('../public/data/', import.meta.url);
const sar = JSON.parse(await readFile(new URL('sar/index.json', root), 'utf8'));
const dates = sar.observations.filter((o) => o.areaId === 'la-boca' && o.date.startsWith('2022-'));
if (new Set(dates.map((row) => row.date.slice(0, 10))).size !== 3) throw Error('Review the case study dates');
const records = {};
// POWER asks clients to issue a single request at a time.
for (const row of dates) {
  const { record, result } = await fetchPrecipitationRecord(row.date);
  records[result.date] = record;
  console.log(result.date, result.start, result.end, result.totalMm + ' mm');
}
const destination = new URL('nasa/precipitation-la-boca-2022.json', root);
const temp = new URL(destination.href + '.' + process.pid + '.tmp');
await writeFile(temp, JSON.stringify(records, null, 2) + '\n');
await rename(temp, destination);
