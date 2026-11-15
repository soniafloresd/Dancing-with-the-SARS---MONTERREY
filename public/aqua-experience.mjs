import { latestAt, labelDate, number, qualityLabel, timestamp, safeUrl } from './aqua-data.mjs';
import { radarAt, radarLayerAt, radarAbsenceMessage } from './aqua-temporal.mjs';

// Citizen-facing presentation only. Scientific observations remain immutable.
export function createExperience({ getContext, onLatest, onCity, onWater, onRetry }) {
  const $ = id => document.getElementById(id);
  let urbanState = { status: 'disabled', message: 'Capa desactivada.' };
  let previewUrl = '';
  const toggle = $('experience-toggle');
  toggle?.addEventListener('click', () => {
    const advanced = document.body.dataset.experience !== 'advanced';
    document.body.dataset.experience = advanced ? 'advanced' : 'basic';
    toggle.setAttribute('aria-pressed', String(advanced));
    toggle.textContent = 'Herramientas avanzadas';
    render();
  });
  $('latest-evidence')?.addEventListener('click', onLatest);
  $('nav-city')?.addEventListener('click', event => { event.preventDefault(); onCity(); $('explorar').scrollIntoView(); });
  $('nav-water')?.addEventListener('click', onWater);
  for (const link of document.querySelectorAll('.topbar nav a')) link.addEventListener('click', () => {
    for (const item of document.querySelectorAll('.topbar nav a')) {
      item.classList.toggle('active', item === link);
      if (item === link) item.setAttribute('aria-current', 'location'); else item.removeAttribute('aria-current');
    }
  });
  $('urban-retry')?.addEventListener('click', onRetry);
  $('radar-details')?.addEventListener('toggle', () => {
    $('layer-radar').checked = $('radar-details').open;
    renderRadar();
  });
  $('layer-radar')?.addEventListener('change', renderRadar);
  $('radar-preview-image')?.addEventListener('error', () => {
    if (!previewUrl || !$('radar-details').open || !$('layer-radar').checked) { renderRadar(); return; }
    $('radar-preview-image').hidden = true;
    $('radar-preview-empty').hidden = false;
    $('radar-preview-empty').textContent = 'No se pudo cargar el radar original. Cierra y vuelve a abrir esta vista para reintentar.';
    previewUrl = '';
  });
  // Re-resolve the selected acquisition on completion. A late image event must
  // never reveal evidence from a different date or resurrect an absent layer.
  $('radar-preview-image')?.addEventListener('load', renderRadar);

  function renderRadar() {
    if (!$('radar-preview-image')) return;
    const { sar, selected, currentDate, reservoirs } = getContext();
    const row = radarAt(sar.observations, selected, currentDate);
    const reservoir = reservoirs.find(area => area.id === selected);
    const url = safeUrl(row?.assets?.radarImage);
    const shown = $('radar-details').open && $('layer-radar').checked;
    const image = $('radar-preview-image');
    if (!url) { previewUrl = ''; image.removeAttribute('src'); }
    image.alt = `Radar Sentinel-1 original de ${reservoir?.name ?? ''}, ${labelDate(row?.date)}. Textura de retrodispersión; no es una máscara de agua.`;
    if (shown && url && previewUrl !== url) { previewUrl = url; image.src = url; }
    const decoded = Boolean(url && previewUrl === url && image.complete && image.naturalWidth > 0 &&
      image.currentSrc === new URL(url, document.baseURI).href);
    image.hidden = !shown || !decoded;
    $('radar-preview-empty').hidden = shown && decoded;
    $('radar-preview-empty').textContent = !row ? radarAbsenceMessage(sar.observations, selected, currentDate) : shown ? 'Cargando la imagen original de esta adquisición…' : 'Activa la imagen original para inspeccionar el radar.';
    $('radar-preview-caption').textContent = row ? `${reservoir?.name} · ${labelDate(row.date)} UTC · ${qualityLabel(row.quality)}. La imagen original puede contener tierra y sombras. Esta vista no cubre el mapa.` : 'No se sustituye una adquisición ausente por una imagen futura.';
    const source = safeUrl(row?.assets?.metadata);
    $('radar-preview-link').hidden = !source;
    if (source) $('radar-preview-link').href = source;
  }

  function renderUrban() {
    if (!$('urban-layer-status')) return;
    const { urban, date, currentDate, mode } = getContext();
    const enabled = $('layer-urban').checked;
    const row = latestAt(urban.observations, 'monterrey', 'built_up_area', currentDate);
    const nearest = [...urban.observations].filter(item => item.variable === 'built_up_area')
      .sort((a, b) => Math.abs(timestamp(a.date) - timestamp(currentDate)) - Math.abs(timestamp(b.date) - timestamp(currentDate)))[0];
    const exact = row?.date === date.slice(0, 4);
    const status = enabled ? urbanState.status : 'disabled';
    $('urban-layer-status').hidden = mode !== 'urban' && status !== 'error';
    $('urban-layer-status').dataset.state = status;
    $('urban-layer-status').setAttribute('aria-busy', String(status === 'loading'));
    let message = enabled ? urbanState.message : 'Capa de ciudad desactivada.';
    if (enabled && !['error', 'loading'].includes(status) && !exact) {
      message = `No hay observación disponible para esta fecha. ${row ? `Se muestra la época anterior ${row.date}.` : 'No se dibuja una época futura.'} ${nearest ? `Época disponible más cercana: ${nearest.date}.` : ''}`;
    }
    $('urban-layer-message').textContent = message;
    $('urban-retry').hidden = status !== 'error';
  }

  function render() {
    const { storage, sar, nisar, selected, currentDate, reservoirs, mode, isNisar } = getContext();
    const advanced = document.body.dataset.experience === 'advanced';
    if ($('water-layer-control')) $('water-layer-control').hidden = mode === 'urban';
    if ($('urban-layer-control')) $('urban-layer-control').hidden = false;
    if ($('urban-note')) $('urban-note').hidden = mode !== 'urban' && !advanced;
    const appStatus = $('app-status');
    if (appStatus?.dataset.fullStatus && !appStatus.classList.contains('error')) {
      appStatus.title = appStatus.dataset.fullStatus;
      appStatus.textContent = advanced ? appStatus.dataset.fullStatus : 'Datos listos · consulta las fechas, fuentes y calidad en cada capa.';
    }
    const row = latestAt(storage.observations, selected, 'storage', currentDate);
    const reservoir = reservoirs.find(area => area.id === selected);
    if ($('hero-storage-value')) {
      $('hero-storage-value').textContent = Number.isFinite(row?.value) ? number(row.value, 1) : 'Sin registro';
      const unit = document.querySelector('.hero-storage-unit');
      if (unit) unit.hidden = !Number.isFinite(row?.value);
      $('hero-storage-name').textContent = reservoir?.name ?? 'Presa seleccionada';
      $('hero-storage-date').textContent = row ? `Registro: ${labelDate(row.date)}${row.granularity === 'month' ? ' · día no especificado' : ''}` : 'Sin registro anterior a esta fecha';
      $('hero-storage-quality').textContent = row ? `${qualityLabel(row.quality)} · volumen reportado, no nivel en tiempo real` : 'La ausencia de datos no significa que la presa esté vacía.';
    }
    if ($('map-quality-note')) {
      $('map-quality-note').textContent = mode === 'urban' ? 'Superficie construida estimada · no es industria' : isNisar ? 'NISAR · vista previa, sin área derivada' : 'Agua candidata · clasificación experimental';
      $('map-quality-note').hidden = mode !== 'urban' && !(isNisar ? radarLayerAt(nisar.layers, selected, currentDate) : radarAt(sar.observations, selected, currentDate));
    }
    renderRadar(); renderUrban();
  }
  return { render, setUrbanStatus(value) { urbanState = value; renderUrban(); } };
}
