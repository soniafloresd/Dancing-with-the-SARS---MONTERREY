import { icon } from './icons.mjs';
const $ = (id) => document.getElementById(id);

export function observationMap() {
  const L = window.L;
  const map = L.map('map', {
    zoomControl: false,
    attributionControl: false,
    scrollWheelZoom: false,
    zoomSnap: 0.05,
    minZoom: 9,
    maxZoom: 17,
    zoomAnimation: false,
    maxBoundsViscosity: 1,
  });
  L.control.scale({ imperial: false, position: 'bottomright', maxWidth: 84 }).addTo(map);
  const layers = L.layerGroup().addTo(map);
  const outlines = new Map();
  let generation = 0,
    extent,
    imageBounds,
    previous;
  const stage = $('map').parentElement;
  function fit() {
    if (!extent) return;
    map.invalidateSize({ pan: false });
    map.setMinZoom(8);
    map.setMaxBounds(null);
    const box = L.latLngBounds(extent);
    const center = box.getCenter();
    const zoom = map.getBoundsZoom(box, false, L.point(34, 34));
    map.setView(center, zoom, { animate: false });
    map.setMinZoom(Math.min(zoom, map.getBoundsZoom(imageBounds, false)));
    map.setMaxBounds(L.latLngBounds(imageBounds).extend(box));
  }
  new ResizeObserver(fit).observe($('map'));
  $('zoom-in').onclick = () => map.zoomIn(0.5);
  $('zoom-out').onclick = () => map.zoomOut(0.5);
  $('center').onclick = fit;
  function expand(on) {
    stage.closest('.geo').classList.toggle('expanded', on);
    document.body.classList.toggle('has-expanded', on);
    for (const node of document.querySelectorAll('body > header, .intro, .summary, footer, .skip'))
      node.inert = on;
    $('expand').setAttribute('aria-pressed', String(on));
    $('expand').innerHTML = icon(on ? 'x' : 'expand');
    $('expand').focus();
  }
  $('expand').onclick = () => expand(!document.body.classList.contains('has-expanded'));
  document.addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('has-expanded')) return;
    if (e.key === 'Escape') expand(false);
    if (e.key === 'Tab') {
      const items = [...stage.closest('.geo').querySelectorAll('button:enabled,select:enabled,[tabindex="0"]')];
      const first = items[0],
        last = items.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  async function geometry(url) {
    if (!outlines.has(url)) {
      const request = fetch(url).then((response) => {
        if (!response.ok) throw Error('Mask unavailable');
        return response.json();
      });
      outlines.set(url, request);
      request.catch(() => outlines.delete(url));
    }
    return outlines.get(url);
  }
  return async function update({ row, before, background, mode, t, date, name }) {
    const ticket = ++generation;
    const rejected = !Number.isFinite(row.value);

    const radar = mode === 'radar';
    $('map').setAttribute('aria-label', `${name} · ${date(row.date)} · Sentinel-1`);
    $('map-error').hidden = true;
    const failed = () => {
      if (ticket !== generation) return;
      $('map-error').textContent = t(
        'A map layer failed to load. Try switching views.',
        'Falló una capa del mapa. Prueba cambiar de vista.',
      );
      $('map-error').hidden = false;
    };
    const url = radar ? row.assets.radarImage : background.url;
    imageBounds = radar ? row.assets.bounds : background.bounds;
    // Fit the actual reservoir, keeping a stable camera when stepping through 2022.
    extent =
      row.areaId === 'la-boca' && !radar && background.radarDay
        ? [
            [25.403, -100.156],
            [25.449, -100.121],
          ]
        : row.assets.bounds;
    const reset = previous !== url;
    previous = url;
    layers.clearLayers();
    L.imageOverlay(url, imageBounds, { className: radar ? 'backscatter' : 'optical' })
      .on('error', failed)
      .addTo(layers);
    if (reset) fit();
    $('credit').textContent = radar
      ? `Sentinel-1 · ${date(row.date)} UTC`
      : `Sentinel-2 · ${date(background.date)}${background.partlyCloudy ? t(' · Partly cloudy', ' · Nubes parciales') : ''}${!background.radarDay ? t(' · Context only', ' · Solo contexto') : ''}`;
    $('key').replaceChildren();
    if (rejected) {
      const note = document.createElement('span');
      note.className = 'rejected';
      note.textContent = t('No reliable radar area', 'Sin área fiable por radar');
      $('key').append(note);
    }
    const draws = [row, before].filter((item) => Number.isFinite(item?.value) && item.assets.maskGeojson);
    const shapes = await Promise.allSettled(draws.map((item) => geometry(item.assets.maskGeojson)));
    if (ticket !== generation) return;
    shapes.forEach((shape, i) => {
      if (shape.status === 'rejected') return failed();
      const current = draws[i] === row;
      const style = current
        ? { color: '#70f6ff', weight: 2, fillColor: '#00cdf7', fillOpacity: radar ? 0.38 : 0.74 }
        : { color: '#ffdb75', className: 'baseline', weight: 2.3, fill: false, dashArray: '6 5' };
      const layer = L.geoJSON(shape.value, { style, interactive: false, smoothFactor: 0.65 }).addTo(layers);
      const button = document.createElement('button');
      button.innerHTML = `<span class="line-${current ? 'now' : 'then'}"></span>${date(draws[i].date)}`;
      button.title = t('Toggle estimated water outline', 'Alternar contorno estimado de agua');
      button.setAttribute('aria-pressed', 'true');
      button.onclick = () => {
        const active = layers.hasLayer(layer);
        if (active) layers.removeLayer(layer);
        else layers.addLayer(layer);
        button.setAttribute('aria-pressed', String(!active));
      };
      $('key').append(button);
    });
  };
}
