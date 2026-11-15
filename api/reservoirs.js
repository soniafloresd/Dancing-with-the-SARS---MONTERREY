import { RESERVOIRS } from '../src/config.mjs';
export default function handler(request, response) {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'HEAD'].includes(request.method)) { response.statusCode = 405; return response.end(JSON.stringify({ error: 'Método no permitido.' })); }
  response.end(request.method === 'HEAD' ? undefined : JSON.stringify(RESERVOIRS));
}
