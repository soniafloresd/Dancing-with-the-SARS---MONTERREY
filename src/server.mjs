import http from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESERVOIRS } from './config.mjs';
import { fetchCatalog } from './catalog.mjs';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const inFlight = new Map();
const MIME = { '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mjs': 'text/javascript; charset=utf-8',
  '.geojson': 'application/geo+json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.vtt': 'text/vtt; charset=utf-8',
  '.mp4': 'video/mp4', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8' };

export async function refreshSnapshot(reservoir, { dataDir = path.join(ROOT, 'data'), fetchImpl, persist = true } = {}) {
  const catalog = await fetchCatalog(reservoir, { fetchImpl });
  // Do not replace a known complete snapshot with a failed or partial refresh.
  if (persist && catalog.collections.every(collection => collection.complete)) {
    await mkdir(dataDir, { recursive: true });
    const destination = path.join(dataDir, `${reservoir.id}.json`);
    const temporary = `${destination}.${process.pid}.${crypto.randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(catalog, null, 2));
    await rename(temporary, destination);
  }
  return catalog;
}

export async function getCatalog(reservoir, refresh = false, options = {}) {
  const dataDir = options.dataDir ?? path.join(ROOT, 'data');
  let snapshot;
  try { snapshot = JSON.parse(await readFile(path.join(dataDir, `${reservoir.id}.json`), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
  if (!refresh && snapshot) return { ...snapshot, source: 'snapshot' };
  const key = `${dataDir}:${reservoir.id}`;
  try {
    if (!inFlight.has(key)) inFlight.set(key, refreshSnapshot(reservoir, options).finally(() => inFlight.delete(key)));
    const live = await inFlight.get(key);
    if (snapshot && live.collections.some(collection => !collection.complete)) {
      return { ...snapshot, source: 'snapshot', warning: `La actualización fue parcial. Se conserva la consulta completa de ${snapshot.generatedAt}.` };
    }
    return live;
  } catch (error) {
    if (!snapshot) throw error;
    return { ...snapshot, source: 'snapshot', warning: `No se pudo actualizar: ${error.message} Se conserva la consulta de ${snapshot.generatedAt}.` };
  }
}

function json(response, code, value) {
  response.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

export function createServer(options = {}) {
  return http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { error: 'Método no permitido.' });
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname === '/api/reservoirs') return json(response, 200, RESERVOIRS);
      if (url.pathname === '/api/health') return json(response, 200, { ok: true });
      if (url.pathname === '/api/catalog') {
        const reservoir = RESERVOIRS.find(item => item.id === (url.searchParams.get('reservoir') ?? 'cerro-prieto'));
        if (!reservoir) return json(response, 400, { error: 'Presa desconocida.' });
        try { return json(response, 200, await getCatalog(reservoir, url.searchParams.get('refresh') === '1', options)); }
        catch (error) { return json(response, 502, { error: error.message }); }
      }
      if (url.pathname.startsWith('/api/')) return json(response, 404, { error: 'Ruta desconocida.' });
      let base = path.join(ROOT, 'public');
      let relative = decodeURIComponent(url.pathname === '/' ? '/explorer.html' : url.pathname);
      if (relative.startsWith('/vendor/leaflet/')) {
        base = path.join(ROOT, 'node_modules', 'leaflet', 'dist');
        relative = relative.slice('/vendor/leaflet'.length);
      } else if (['/docs/nisar-verification.md', '/docs/processing.md', '/docs/DATA_CONTRACT.md', '/docs/DEMO.md', '/docs/PITCH.md'].includes(relative)) {
        base = path.join(ROOT, 'docs');
        relative = relative.slice('/docs'.length);
      }
      const target = path.resolve(base, `.${relative}`);
      const derivedMask = /^data\/diagnostics\/[a-zA-Z0-9_-]+\.tif$/.test(path.relative(base,target).split(path.sep).join('/'));
      const contentType = derivedMask ? 'image/tiff' : MIME[path.extname(target)];
      if (!target.startsWith(`${base}${path.sep}`) || !contentType) return json(response, 404, { error: 'Archivo no encontrado.' });
      const content = await readFile(target);
      response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch (error) {
      json(response, error.code === 'ENOENT' || error.code === 'EISDIR' ? 404 : 500, { error: 'No se pudo completar la solicitud.' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  createServer().listen(port, '127.0.0.1', () => console.log(`WaterPulse NL: http://127.0.0.1:${port}`));
}
