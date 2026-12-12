import { cp, mkdir, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'dist');
const allowed = new Set(['.woff2', '.txt', '.html', '.js', '.mjs', '.css', '.json', '.geojson', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.mp4', '.vtt']);

// This explicit file allowlist prevents environments, raw rasters and private caches
// from becoming part of the distributable. Source files are never removed.
async function copyPublic(directory, relative = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) throw new Error(`Hidden file in public: ${entry.name}`);
    const source = path.join(directory, entry.name), next = path.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symlinks are not allowed in public: ${next}`);
    if (entry.isDirectory()) { await copyPublic(source, next); continue; }
    if (!allowed.has(path.extname(entry.name)) && !(relative === path.join('data','diagnostics') && /^[a-zA-Z0-9_-]+\.tif$/.test(entry.name))) throw new Error(`Unexpected public file type: ${next}`);
    const info = await stat(source);
    if (info.size > 25 * 1024 * 1024) throw new Error(`Browser asset exceeds 25 MB: ${next}`);
    await mkdir(path.dirname(path.join(output, next)), { recursive: true });
    await cp(source, path.join(output, next));
  }
}
await mkdir(output, { recursive: true });
await copyPublic(path.join(root, 'public'));
await cp(path.join(root, 'node_modules/leaflet/dist'), path.join(output, 'vendor/leaflet'), { recursive: true });
await cp(path.join(root, 'node_modules/leaflet/LICENSE'), path.join(output, 'vendor/leaflet/LICENSE'));
await mkdir(path.join(output, 'docs'), { recursive: true });
for (const name of ['nisar-verification.md', 'processing.md', 'DATA_CONTRACT.md', 'DEMO.md', 'PITCH.md']) {
  await cp(path.join(root, 'docs', name), path.join(output, 'docs', name));
}
for (const file of ['explorer.html', 'explorer.mjs', 'aqua.html', 'aqua.mjs', 'aqua-map.mjs', 'aqua-chart.mjs', 'data/hydrology/storage.json', 'data/sar/index.json', 'data/urban/index.json']) {
  await readFile(path.join(output, file));
}
console.log('AQUA PULSE build ready: dist/ (static assets; API handlers remain in api/).');
