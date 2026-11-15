// Refresh only the storage provenance and diagnostics; preserve the original
// weather/climate responses and their actual retrieval dates.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { storageDiagnostics, persistenceBacktest } from '../../public/aqua-forecast.mjs';

const storageUrl = new URL('../../public/data/hydrology/storage.json', import.meta.url);
const forecastUrl = new URL('../../public/data/forecast/index.json', import.meta.url);
const storageRaw = await readFile(storageUrl, 'utf8');
const storage = JSON.parse(storageRaw);
const artifact = JSON.parse(await readFile(forecastUrl, 'utf8'));
artifact.generatedAt = new Date().toISOString();
artifact.storageSha256 = createHash('sha256').update(storageRaw).digest('hex');
artifact.storageAudit = storageDiagnostics(storage.observations);
artifact.backtest = persistenceBacktest(storage.observations);
const temporary = new URL('../../public/data/forecast/index.json.tmp', import.meta.url);
await writeFile(temporary, `${JSON.stringify(artifact)}\n`);
await rename(temporary, forecastUrl);
console.log(`Storage diagnostics refreshed: ${artifact.storageAudit.total} records. Weather and climate preserved.`);
