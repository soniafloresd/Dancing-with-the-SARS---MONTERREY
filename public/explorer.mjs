import { matchingTrial } from './diagnostics.mjs';
import { latestAt, escapeHtml as e } from './aqua-data.mjs';
import { observationCatalog } from './aqua-temporal.mjs';
import { observationMap } from './observation-map.mjs';
import { icon } from './icons.mjs';
import { createContext } from './context.mjs';
import { createGuide } from './field-guide.mjs';

const $ = (id) => document.getElementById(id);
const all = (selector) => document.querySelectorAll(selector);
const params = new URLSearchParams(location.search);
const day = (row) => row.date.slice(0, 10);
let lang = params.get('lang') === 'es' ? 'es' : 'en';
const t = (en, es) => (lang === 'es' ? es : en);
const date = (value, short = false) =>
  new Intl.DateTimeFormat(t('en-US', 'es-MX'), {
    timeZone: 'UTC',
    year: 'numeric',
    month: short ? 'short' : 'long',
    ...(value.length > 7 ? { day: 'numeric' } : {}),
  }).format(new Date(value));
const number = (value) => new Intl.NumberFormat(t('en-US', 'es-MX'), { maximumFractionDigits: 2 }).format(value);
const dialog = document.querySelector('dialog');
for (const node of all('[data-icon]')) node.outerHTML = icon(node.dataset.icon);

function localize() {
  document.documentElement.lang = t('en', 'es-MX');
  for (const node of all('[data-copy]')) node.textContent = t(...node.dataset.copy.split('|'));
  for (const node of all('[data-label]')) {
    const label = t(...node.dataset.label.split('|'));
    node.setAttribute('aria-label', label);
    if (node.tagName === 'BUTTON') node.title = label;
  }
  for (const id of ['en', 'es']) $(id).setAttribute('aria-pressed', String(lang === id));
}
localize();
function connectivity() {
  $('network').hidden = navigator.onLine;
}
window.addEventListener('offline', connectivity);
window.addEventListener('online', connectivity);
connectivity();
async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error(path);
  return response.json();
}

async function start() {
  const [reservoirs, sar, storage, urban, optical, replay, hls] = await Promise.all([
    json('/api/reservoirs'),
    json('/data/sar/index.json'),
    json('/data/hydrology/storage.json'),
    json('/data/urban/index.json').catch(() => ({ layers: [], observations: [] })),
    json('/data/optical/index.json').catch(() => ({ layers: [] })),
    json('/data/diagnostics/la-boca-2022.json').catch(() => null),
    json('/data/nasa/hls-july.json').catch(() => null),
  ]);
  let area,
    rows,
    index,
    before,
    manualBaseline,
    mode = params.get('view') === 'radar' ? 'radar' : 'satellite',
    timer;
  let swipeRequested = params.get('swipe') !== 'off',
    swipe = false;
  const hidden = new Set(
    (params.get('hidden') ?? '').split(',').filter((x) => ['current', 'earlier'].includes(x)),
  );
  $('divider').value = params.get('divider') ?? '50';
  const context = createContext({
    t,
    date,
    number,
    storage,
    sar,
    urban,
    json,
    selectCase: (date) => {
      choose('la-boca', date);
      $('stamp').scrollIntoView({ block: 'center' });
    },
    sync,
  });
  const map = window.L
    ? observationMap(sync)
    : async () => {
        throw Error('Leaflet unavailable');
      };
  const guide = createGuide($('learn'), {
    sar,
    storage,
    optical,
    replay: Array.isArray(replay?.observations) ? replay : null,
    onExplore(id, day) {
      dialog.close();
      mode = 'satellite';
      choose(id, day);
      $('stamp').scrollIntoView({ block: 'center' });
      $('dates').querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    },
  });
  const names = ['la-boca', 'cerro-prieto', 'el-cuchillo'];
  for (const id of names) {
    const reservoir = reservoirs.find((r) => r.id === id);
    const button = document.createElement('button');
    button.dataset.area = id;
    button.innerHTML = `<img src="/shapes/${id}.svg" width="32" height="32" alt="">${e(reservoir.name)}`;
    button.onclick = () => choose(id, day(rows[index]), manualBaseline);
    $('reservoirs').append(button);
  }

  function choose(id, selected, baseline) {
    stop();
    if (area && (area.id !== id || day(rows[index]) !== selected)) hidden.clear();
    area = reservoirs.find((r) => r.id === id) ?? reservoirs.find((r) => r.id === 'la-boca');
    rows = observationCatalog({ sar, mode: 'radar', areaId: area.id }).rows;
    if (!rows.length) throw Error('No acquisitions');
    const chosen = rows.findIndex((row) => day(row) === selected);
    index =
      chosen < 0
        ? Math.max(
            0,
            rows.findIndex((row) => day(row) === '2022-07-20'),
          )
        : chosen;
    for (const button of all('[data-area]'))
      button.setAttribute('aria-pressed', String(button.dataset.area === area.id));
    $('dates').replaceChildren();
    rows.forEach((row, i) => {
      const button = document.createElement('button');
      button.onclick = () => {
        stop();
        select(i);
      };
      button.onkeydown = (event) => {
        const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: rows.length - 1 }[event.key];
        if (rows[next]) {
          event.preventDefault();
          stop();
          select(next);
          $('dates').children[next].focus();
        }
      };
      $('dates').append(button);
    });
    manualBaseline = baseline;
    select(index);
  }
  function select(i) {
    if (index !== i) hidden.clear();
    index = i;
    // Default to the previous observation, never infer an area for a rejected scene.
    if (
      manualBaseline &&
      manualBaseline !== 'none' &&
      !rows.slice(0, i).some((row) => day(row) === manualBaseline)
    ) {
      manualBaseline = undefined;
    }
    before =
      manualBaseline === 'none'
        ? null
        : (rows.slice(0, i).find((row) => day(row) === manualBaseline) ?? rows[i - 1] ?? null);
    render();
  }

  function metrics(row) {
    const volume = latestAt(storage.observations, area.id, 'storage', row.date);
    const hasValue = Number.isFinite(row.value);
    const comparable =
      hasValue && before?.value > 0 && row.sourceId.split('_')[0] === before.sourceId.split('_')[0];
    const percent = comparable ? Math.round(100 * (row.value / before.value - 1)) : null;
    const change = comparable
      ? `<span class="change ${percent < 0 ? 'down' : 'up'}">${percent < 0 ? '↘' : percent > 0 ? '↗' : ''} ${Math.abs(percent)}%</span>`
      : '';
    const bars = comparable
      ? [before, row]
          .map(
            (r, i) =>
              `<div class="bar"><span>${date(r.date, true)}</span><div><i style="width:${(100 * r.value) / Math.max(row.value, before.value)}%"></i></div><b>${number(r.value)} km²</b></div>`,
          )
          .join('')
      : '';
    const record = matchingTrial(replay, row);
    const trial = record?.sensitivity;
    const earlierTrial = before && matchingTrial(replay, before)?.sensitivity;
    const tests = ['minus1DbKm2', 'plus1DbKm2'];
    const drops =
      trial && earlierTrial && tests.every((k) => earlierTrial[k] > trial[k])
        ? tests.map((k) => Math.round(100 * (1 - trial[k] / earlierTrial[k]))).sort((a, b) => a - b)
        : null;
    const caveat = !hasValue
      ? t(
          'The radar classification failed its quality check. The water area is unknown, not zero.',
          'La clasificación de radar no superó el control de calidad. El área se desconoce, no es cero.',
        )
      : before && !Number.isFinite(before.value)
        ? t('No reliable area for the earlier date.', 'Sin área fiable para la fecha anterior.')
        : before && !comparable
          ? t(
              'Different satellites. Compare outlines visually only.',
              'Satélites distintos. Compara los contornos solo de forma visual.',
            )
          : t(
              'Experimental radar estimate of the main water body. Small pools may be missed.',
              'Estimación experimental del cuerpo principal de agua. Puede omitir zonas aisladas.',
            );
    $('readings').innerHTML = `<h2>${e(area.name)}</h2>
      <p class="location">${e(area.region.replace(' ·', ','))}</p>
      <div class="metric"><h3>${icon('waves')}${t('Water surface', 'Superficie de agua')}</h3>
        <div class="value">${hasValue ? `${number(row.value)} <small>km²</small>` : `<small>${t('No reliable estimate', 'Sin estimación fiable')}</small>`}${change}</div>
        ${bars ? `<div class="bars">${bars}</div>` : ''}
        <p class="note">${drops ? t(`Experimental. Changing the radar threshold by ±1 dB gives drops of ${drops[0]}% and ${drops[1]}%.`, `Experimental. Al variar el umbral de radar en ±1 dB, las caídas son de ${drops[0]}% y ${drops[1]}%.`) : caveat}</p>
        ${trial ? `<button class="trial" data-diagnostic>${t('Test the threshold', 'Probar el umbral')} ${icon('arrow')}</button>` : ''}
      </div>
      <div class="metric storage"><h3>${icon('drop')}${t('Stored water', 'Agua almacenada')}</h3>
        <div class="value">${volume ? `${number(volume.value)} <small>hm³</small>` : `<small>${t('No prior record', 'Sin registro anterior')}</small>`}</div>
        <p class="note">${volume ? `${volume.quality === 'estimated' ? t('Official estimate', 'Estimación oficial') : t('Official record', 'Registro oficial')} · ${date(volume.date)}${volume.granularity === 'month' ? t(' (day unknown)', ' (sin día)') : ''}` : t('Storage is reported separately from radar.', 'El volumen se reporta por separado del radar.')}</p>
      </div>`;
  }

  $('readings').onclick = (event) => {
    if (event.target.closest('[data-diagnostic]')) openPanel('research', true);
  };
  function render() {
    const row = rows[index];
    const dates = $('dates');
    [...dates.children].forEach((button, i) => {
      const record = rows[i];
      const month = new Intl.DateTimeFormat(t('en-US', 'es-MX'), { month: 'short', timeZone: 'UTC' }).format(
        new Date(record.date),
      );
      const label =
        date(record.date) + (record.value == null ? t(' · No reliable estimate', ' · Sin estimación fiable') : '');
      button.title = label;
      button.setAttribute('aria-label', month + ' ' + record.date.slice(0, 4) + ' · ' + label + ' UTC');
      button.setAttribute('aria-pressed', String(i === index));
      button.tabIndex = i === index ? 0 : -1;
      button.className = i < index ? 'elapsed' : '';
      button.classList.toggle('unavailable', record.value == null);
      button.innerHTML = `<i></i><span>${month} <b>${record.date.slice(0, 4)}</b></span>`;
    });
    dates.style.setProperty('--count', rows.length);
    dates.style.setProperty('--progress', `${(100 * index) / Math.max(1, rows.length - 1)}%`);
    $('play').disabled = rows.length < 2;
    $('baseline').innerHTML =
      `<option value="">${t('Off', 'Sin comparar')}</option>` +
      rows
        .slice(0, index)
        .reverse()
        .map(
          (r) =>
            `<option value="${day(r)}">${date(r.date, true)}${r.value == null ? t(' · rejected', ' · rechazada') : ''}</option>`,
        )
        .join('');
    $('baseline').value = before ? day(before) : '';
    $('baseline').disabled = !index;
    $('stamp').textContent = date(row.date);
    metrics(row);
    const background =
      optical.layers.find((l) => l.areaId === area.id && l.radarDay === day(row)) ??
      urban.layers.find((l) => l.id === 'satellite-' + area.id);
    for (const key of ['satellite', 'radar']) $(key).setAttribute('aria-pressed', String(mode === key));
    const earlier = before && optical.layers.find((l) => l.areaId === area.id && l.radarDay === day(before));
    const paired = !!before && (mode === 'radar' || (!!earlier && !!background?.radarDay));
    swipe = paired && swipeRequested;
    $('split').disabled = !paired;
    $('split').title = paired
      ? t('Compare two dated images', 'Comparar dos imágenes fechadas')
      : t(
          'Select a prior date and switch to radar to compare scans',
          'Elige una fecha anterior y cambia a radar para comparar',
        );
    $('split').setAttribute('aria-pressed', String(swipe));
    map({
      row,
      before,
      background,
      earlier,
      swipe,
      hidden,
      mode,
      t,
      date: (v) => date(v, true),
      name: area.name,
    }).catch(() => {
      $('map-error').hidden = false;
      $('map-error').textContent = t(
        'Map unavailable. The measurements are still accessible.',
        'Mapa no disponible. Aún puedes consultar las mediciones.',
      );
    });
    updatePlay();
    context.render(row, area);
    sync();
  }
  function sync() {
    const row = rows[index];
    const query = new URLSearchParams({
      lang,
      area: area.id,
      date: day(row),
      compare: before ? day(before) : 'none',
      view: mode,
      swipe: swipeRequested ? 'on' : 'off',
      divider: $('divider').value,
      topic: context.topic,
      ...(context.liters !== 100 ? { liters: context.liters } : {}),
      ...(!manualBaseline ? { baseline: 'auto' } : {}),
      ...(hidden.size ? { hidden: [...hidden].join(',') } : {}),
    });
    $('full').href = '/aqua.html?' + query;
    history.replaceState(null, '', '?' + query + location.hash);
  }

  $('split').onclick = () => {
    stop();
    swipeRequested = !swipeRequested;
    render();
  };
  let shareTimer;
  $('share').onclick = async () => {
    stop();
    clearTimeout(shareTimer);
    const status = $('share-status');
    try {
      await navigator.clipboard.writeText(location.href);
      status.textContent = t('Link copied', 'Enlace copiado');
      shareTimer = setTimeout(() => status.replaceChildren(), 2400);
    } catch {
      const input = document.createElement('input');
      input.readOnly = true;
      input.value = location.href;
      input.setAttribute('aria-label', t('Copy this URL', 'Copia esta URL'));
      status.replaceChildren(input);
      input.select();
      input.onblur = () => status.replaceChildren();
    }
  };
  function updatePlay() {
    const label = timer ? t('Pause', 'Pausar') : t('Play observations', 'Reproducir observaciones');
    $('play').setAttribute('aria-label', label);
    $('play').title = label;
    $('play').innerHTML = icon(timer ? 'pause' : 'play');
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    updatePlay();
  }
  $('play').onclick = () => {
    if (timer) return stop();
    if (index === rows.length - 1) select(0);
    timer = setInterval(() => {
      select(index + 1);
      if (index === rows.length - 1) stop();
    }, 2500);
    updatePlay();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  window.addEventListener('pagehide', stop);
  $('baseline').onchange = (event) => {
    stop();
    manualBaseline = event.target.value || 'none';
    select(index);
  };
  for (const key of ['radar', 'satellite'])
    $(key).onclick = () => {
      mode = key;
      render();
    };
  for (const key of ['es', 'en'])
    $(key).onclick = () => {
      lang = key;
      localize();
      render();
    };
  $('close').onclick = () => dialog.close();
  for (const button of all('[data-open]')) button.onclick = () => openPanel(button.dataset.open);
  async function openPanel(section, diagnostic = false) {
    stop();
    for (const node of all('.dialog-body > div')) node.hidden = node.id !== section;
    $('modal-title').textContent = {
      learn: t('Learning guide', 'Guía de aprendizaje'),
      research: t('Research', 'Investigación'),
      about: t('About AquaPulse', 'Acerca de AquaPulse'),
    }[section];
    dialog.showModal();
    dialog.scrollTop = 0;
    if (section === 'learn') guide.render(lang);
    if (section === 'about') {
      $('about').lang = lang;
      $('about').innerHTML =
        `<p>${t('Explore ten radar observations of three reservoirs that supply Monterrey. Dates are in UTC. Each step is one satellite pass, so time intervals vary.', 'Explora diez observaciones de radar de tres presas que abastecen a Monterrey. Las fechas están en UTC. Cada paso corresponde a una adquisición, con intervalos variables.')}</p>
        <h3>${t('Reading the map', 'Cómo leer el mapa')}</h3>
        <p>${t('Cyan marks the main water body detected by Sentinel-1. A dashed line traces the earlier estimate. Select a date in the map legend to hide its outline. In a split view the left image is earlier. Each optical image has its own date. A cross on the timeline marks a rejected estimate.', 'El color cian indica el cuerpo principal de agua detectado por Sentinel-1. La línea discontinua marca la estimación anterior. Elige una fecha en la leyenda para ocultar su contorno. Al deslizar, la imagen anterior queda a la izquierda. Cada imagen óptica tiene su propia fecha. Una cruz en la línea de tiempo indica una estimación rechazada.')}</p>
        <p>${t('These experimental estimates measure surface in km². To know how much water is stored, use official volume reports. One hm³ is a million cubic metres.', 'Las estimaciones experimentales miden superficie en km². Para conocer el volumen almacenado, consulta los reportes oficiales. Un hm³ equivale a un millón de metros cúbicos.')}</p>
        <a href="${e($('full').href)}">${t('Visit the full Spanish observatory for city growth, aquifers and scenarios', 'Consulta crecimiento urbano, acuíferos y escenarios en el observatorio')} ↗</a>`;
    }
    if (section === 'research') {
      $('research').textContent = t('Loading evidence…', 'Cargando datos…');
      try {
        const { renderResearch } = await import('./research.mjs');
        await renderResearch($('research'), {
          sar,
          storage,
          optical,
          areaId: area.id,
          date: rows[index].date,
          beforeDate: before?.date ?? '',
          lang,
          name: area.name,
          replay,
          hls,
          diagnostic,
          topic: context.topic,
          investigation: location.href,
        });
      } catch {
        $('research').textContent = t(
          'Evidence unavailable. Reopen to retry.',
          'Datos no disponibles. Vuelve a abrir para reintentar.',
        );
      }
    }
  }
  $('panels').hidden = false;
  choose(
    params.get('area') || 'la-boca',
    params.get('date') || '2022-07-20',
    params.get('baseline') === 'auto' ? undefined : params.get('compare'),
  );
  $('loading').hidden = true;
}
start().catch((error) => {
  console.error(error);
  $('loading').innerHTML =
    `${t('Unable to load the explorer.', 'No se pudo cargar el explorador.')} <a href="">${t('Try again', 'Reintentar')}</a> · <a href="/aqua.html">Observatorio</a>`;
});
