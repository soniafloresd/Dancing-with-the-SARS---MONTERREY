import { combinedStorage, labelDate, number, timestamp, escapeHtml as e, safeUrl } from './aqua-data.mjs';

export function createUrbanStory(element, { urban, storage }) {
  const rows = urban.observations.filter(row => row.variable === 'built_up_area' && Number.isFinite(row.value))
    .sort((a, b) => timestamp(a.date) - timestamp(b.date));
  const available = rows.filter(row => urban.layers.some(layer => layer.sourceId === row.sourceId && safeUrl(layer.url)));
  if (available.length < 2) {
    element.innerHTML = '<p class="empty-message">Faltan dos épocas urbanas verificadas para comparar. Puedes seguir explorando las reservas de agua.</p>';
    return;
  }
  const options = selected => available.map(row => `<option value="${e(row.date)}"${row.date === selected ? ' selected' : ''}>${e(row.date)}</option>`).join('');
  const context = urban.layers.find(layer => layer.id === 'satellite-monterrey' && safeUrl(layer.url));
  element.innerHTML = `<h3 class="urban-comparison-title"></h3><div class="urban-compare-toolbar"><div><span class="urban-legend" aria-hidden="true"></span>Área urbanizada · estimación GHSL</div><label class="urban-overlay-toggle"><input type="checkbox" checked> Mostrar área urbanizada</label></div>
    <div class="urban-compare-grid">${['before', 'after'].map((side, index) => `<figure class="urban-epoch"><div class="urban-epoch-heading"><label for="urban-${side}-year">${index ? 'Después' : 'Antes'}</label><select id="urban-${side}-year">${options(index ? available.at(-1).date : available[0].date)}</select></div><div data-urban-figure="${side}"></div></figure>`).join('')}</div>
    <p class="urban-change" role="status"></p><p class="urban-map-note">Mismo territorio y escala. Verde: superficie construida estimada; la transparencia puede indicar cero construido o datos ausentes.</p><p class="urban-context-note"></p>`;
  const update = () => {
    const pair = ['before', 'after'].map(side => available.find(row => row.date === element.querySelector(`#urban-${side}-year`).value));
    pair.forEach((row, index) => {
      const side = index ? 'after' : 'before';
      const layer = urban.layers.find(item => item.sourceId === row.sourceId && safeUrl(item.url));
      const source = urban.sources.find(item => item.id === row.sourceId);
      const url = safeUrl(layer.url);
      const sourceUrl = safeUrl(source?.url);
      const alignedContext = context && JSON.stringify(context.bounds) === JSON.stringify(layer.bounds) ? context : null;
      const holder = element.querySelector(`[data-urban-figure="${side}"]`);
      holder.innerHTML = `<div class="urban-map-image">${alignedContext ? `<img class="urban-context-image" src="${e(safeUrl(alignedContext.url))}" width="1200" height="1110" loading="lazy" alt="Referencia satelital fija de Monterrey, ${e(labelDate(alignedContext.date))}; no representa el año histórico.">` : ''}<img class="urban-built-image" src="${e(url)}" width="1000" height="925" loading="lazy" alt="Superficie construida estimada en ${e(row.date)} en el rectángulo de estudio de Monterrey, entre 25.5 y 26 grados norte y 100.6 y 100 grados oeste."><span class="urban-north" aria-hidden="true">N ↑</span><p class="urban-image-error" hidden>No se pudo cargar esta época. <button type="button" class="text-button">Reintentar imagen</button></p><p class="urban-context-error" hidden>Referencia satelital no disponible.</p></div><figcaption><strong>${number(row.value, 1)} <span>km²</span></strong><span>Época ${e(row.date)} · GHSL${sourceUrl ? ` · <a href="${e(sourceUrl)}" target="_blank" rel="noopener noreferrer">Fuente ↗</a>` : ''}</span></figcaption>`;
      const image = holder.querySelector('.urban-built-image');
      const error = holder.querySelector('.urban-image-error');
      image.addEventListener('error', () => { image.hidden = true; error.hidden = false; });
      image.addEventListener('load', () => { image.hidden = false; error.hidden = true; });
      holder.querySelector('button').addEventListener('click', () => { image.src = url; });
      holder.querySelector('.urban-context-image')?.addEventListener('error', event => {
        event.target.hidden = true; holder.querySelector('.urban-context-error').hidden = false;
      });
    });
    const [before, after] = pair;
    const difference = after.value - before.value;
    element.querySelector('.urban-comparison-title').textContent = `Monterrey en ${before.date} vs. Monterrey en ${after.date}`;
    element.querySelector('.urban-change').textContent = before.date === after.date ? 'Has elegido la misma época en ambos mapas.'
      : Number(after.date) < Number(before.date) ? 'Estás comparando en orden inverso. Cada mapa conserva su época y superficie real.'
      : `${number(Math.abs(difference), 1)} km² ${difference >= 0 ? 'más' : 'menos'} de superficie construida estimada entre ${before.date} y ${after.date}. Puede influir en la demanda de agua, junto con la población, las actividades económicas y su eficiencia.`;
    const hasAlignedContext = element.querySelectorAll('.urban-context-image').length === 2;
    element.querySelector('.urban-context-note').textContent = hasAlignedContext ? `Fondo Sentinel-2 · ${labelDate(context.date)} · referencia fija para ubicar el territorio, no una imagen histórica.` : 'No hay una referencia satelital compatible para ambas épocas; se muestran las capas urbanas sin atribuirles un fondo histórico.';
  };
  element.querySelectorAll('select').forEach(select => select.addEventListener('change', update));
  element.querySelector('.urban-overlay-toggle input').addEventListener('change', event => {
    element.classList.toggle('urban-overlay-hidden', !event.target.checked);
  });
  update();
  const water = element.ownerDocument.getElementById('city-water-summary');
  if (water) {
    const official = storage.observations.filter(row => row.quality === 'observed');
    const totals = combinedStorage(official).filter(row => Number.isFinite(row.value)).sort((a, b) => timestamp(a.date) - timestamp(b.date));
    const first = totals[0], latest = totals.at(-1);
    water.innerHTML = latest ? `<p class="city-stat">${number(latest.value, 1)}<span> hm³</span></p><h3>Último registro conjunto incluido</h3><p>${e(labelDate(latest.date))} · suma de registros oficiales de las tres presas en la misma fecha.</p>${first && first !== latest ? `<p class="city-water-earlier">${number(first.value, 1)} hm³ en ${e(labelDate(first.date))}. Consulta la gráfica para ver los cambios y los huecos entre ambos cortes.</p>` : ''}`
      : '<p>No hay un corte oficial compatible de las tres presas para sumar. Consulta cada presa por separado.</p>';
  }
}

async function boot() {
  const element = document.getElementById('urban-comparison');
  if (!element) return;
  try {
    const [urban, storage] = await Promise.all(['/data/urban/index.json', '/data/hydrology/storage.json'].map(async url => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Data unavailable');
      return response.json();
    }));
    createUrbanStory(element, { urban, storage });
  } catch {
    element.innerHTML = '<p class="empty-message">No se pudo cargar la comparación urbana. <button class="quiet-button" type="button">Reintentar</button></p>';
    element.querySelector('button').addEventListener('click', boot);
  }
}
if (typeof document !== 'undefined') boot();
