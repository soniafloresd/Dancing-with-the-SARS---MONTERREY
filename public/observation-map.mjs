import { icon } from './icons.mjs';
const $ = (id) => document.getElementById(id);

export function observationMap(onChange) {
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
  const panes = ['earlier', 'current'].map((name, i) => {
    const pane = map.createPane(name);
    pane.style.zIndex = String(320 + i);
    pane.style.pointerEvents = 'none';
    return { name, pane, renderer: L.svg({ pane: name }) };
  });
  const range = $('divider');
  let split = false;
  function clip() {
    stage.style.setProperty('--split', range.value + '%');
    const { x: w, y: h } = map.getSize();
    const cut = (w * range.valueAsNumber) / 100;
    panes.forEach(({ pane }, i) => {
      if (!split) {
        pane.style.clipPath = '';
        return;
      }
      const x1 = i ? cut : 0,
        x2 = i ? w : cut;
      const points = [
        [x1, 0],
        [x2, 0],
        [x2, h],
        [x1, h],
      ].map((pt) => map.containerPointToLayerPoint(pt));
      pane.style.clipPath = 'polygon(' + points.map((p) => p.x + 'px ' + p.y + 'px').join(',') + ')';
    });
  }
  map.on('move zoom resize', clip);
  range.oninput = () => {
    clip();
    onChange();
  };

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
    for (const node of document.querySelectorAll('body > header, .intro, .summary, footer, .skip, .connections'))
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
      const items = [
        ...stage.closest('.geo').querySelectorAll('button:enabled,select:enabled,input:enabled,[tabindex="0"]'),
      ];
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
  return async function update({ row, before, background, earlier, mode, t, date, name, swipe, hidden }) {
    const ticket = ++generation;

    const radar = mode === 'radar';
    split = swipe;
    $('swipe').hidden = !split;
    range.disabled = !split;
    stage.classList.toggle('paired', split);
    $('key').replaceChildren();
    $('credit').textContent = '';
    layers.clearLayers();
    if (!background && !radar) {
      $('map-error').hidden = false;
      $('map-error').textContent = t(
        'Optical image unavailable. Choose radar.',
        'Imagen óptica no disponible. Elige radar.',
      );
      return;
    }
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
    const imagery = (src, bounds, pane) =>
      L.imageOverlay(src, bounds, {
        className: radar ? 'backscatter' : 'optical',
        pane,
      })
        .on('error', failed)
        .addTo(layers);
    imagery(url, imageBounds, panes[1].name);
    if (split)
      imagery(
        radar ? before.assets.radarImage : earlier.url,
        radar ? before.assets.bounds : earlier.bounds,
        panes[0].name,
      );
    if (reset) fit();
    clip();
    const imageDate = (layer) =>
      date(layer.date) + (layer.partlyCloudy ? t(' · Partly cloudy', ' · Nubes parciales') : '');
    $('credit').textContent = radar
      ? 'Sentinel-1 · UTC'
      : split
        ? 'Sentinel-2 · ' + imageDate(earlier) + '  /  ' + imageDate(background)
        : 'Sentinel-2 · ' +
          imageDate(background) +
          (!background.radarDay ? t(' · Context only', ' · Solo contexto') : '');
    const draws = [before, row].filter(Boolean);
    const shapes = await Promise.allSettled(
      draws.map((item) =>
        Number.isFinite(item.value) && item.assets.maskGeojson ? geometry(item.assets.maskGeojson) : null,
      ),
    );
    if (ticket !== generation) return;
    shapes.forEach((shape, i) => {
      if (shape.status === 'rejected') return failed();
      if (!shape.value) {
        const note = document.createElement('span');
        note.className = 'rejected';
        note.textContent = date(draws[i].date) + t(' · No estimate', ' · Sin estimación');
        $('key').append(note);
        return;
      }
      const current = draws[i] === row;
      const style = current
        ? { color: '#70f6ff', weight: 2, fillColor: '#00cdf7', fillOpacity: radar ? 0.38 : 0.74 }
        : {
            color: '#ffdb75',
            className: 'baseline',
            weight: 2.3,
            fill: split,
            fillColor: '#ffbf27',
            fillOpacity: 0.3,
            dashArray: '6 5',
          };
      const { name: pane, renderer } = panes[split && !current ? 0 : 1];
      const layer = L.geoJSON(shape.value, { pane, renderer, style, interactive: false, smoothFactor: 0.65 });
      const id = current ? 'current' : 'earlier';
      if (!hidden.has(id)) layer.addTo(layers);
      const button = document.createElement('button');
      button.innerHTML = `<span class="line-${current ? 'now' : 'then'}"></span><span><span class="sensor">Radar · </span>${date(draws[i].date)}</span>`;
      button.title = t('Toggle estimated water outline', 'Alternar contorno estimado de agua');
      button.setAttribute('aria-pressed', String(!hidden.has(id)));
      button.setAttribute('aria-label', 'Radar · ' + date(draws[i].date) + ' · ' + button.title);
      button.onclick = () => {
        const active = layers.hasLayer(layer);
        if (active) layers.removeLayer(layer);
        else layers.addLayer(layer);
        if (active) hidden.add(id);
        else hidden.delete(id);
        button.setAttribute('aria-pressed', String(!active));
        onChange();
      };
      $('key').append(button);
    });
  };
}
