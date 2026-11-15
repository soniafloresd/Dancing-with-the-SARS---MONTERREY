import { RESERVOIRS } from '../src/config.mjs';
import { getCatalog } from '../src/server.mjs';
export default async function handler(request, response) {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cache-Control', 'no-store');
  const reply = (code, body) => { response.statusCode = code; response.end(request.method === 'HEAD' ? undefined : JSON.stringify(body)); };
  if (!['GET', 'HEAD'].includes(request.method)) return reply(405, { error: 'Método no permitido.' });
  const url = new URL(request.url, 'https://aqua.invalid');
  const reservoir = RESERVOIRS.find(r => r.id === (url.searchParams.get('reservoir') ?? 'cerro-prieto'));
  if (!reservoir) return reply(400, { error: 'Presa desconocida.' });
  try { reply(200, await getCatalog(reservoir, url.searchParams.get('refresh') === '1', { persist: false })); }
  catch (error) { reply(502, { error: error.message }); }
}
