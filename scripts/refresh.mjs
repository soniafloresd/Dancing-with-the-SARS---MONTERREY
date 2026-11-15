import { RESERVOIRS } from '../src/config.mjs';
import { refreshSnapshot } from '../src/server.mjs';

const selected = process.argv[2];
if (selected && !RESERVOIRS.some(item => item.id === selected)) throw new Error('Presa desconocida. Usa cerro-prieto, la-boca o el-cuchillo.');
for (const reservoir of RESERVOIRS.filter(item => !selected || item.id === selected)) {
  try {
    const catalog = await refreshSnapshot(reservoir);
    console.log(`${reservoir.name} · ${catalog.generatedAt}`);
    for (const collection of catalog.collections) {
      console.log(`  ${collection.maturity}: ${collection.granules.length} productos en zona, ${collection.granules.filter(item => item.coversReferencePoint).length} sobre punto; ${collection.complete ? 'completo' : 'PARCIAL'}`);
    }
    if (catalog.warning) { console.error(catalog.warning); process.exitCode = 1; }
  } catch (error) { console.error(`${reservoir.name}: ${error.message}`); process.exitCode = 1; }
}
