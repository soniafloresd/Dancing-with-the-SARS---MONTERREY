import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { createStorageChart } from '../public/aqua-chart.mjs';
import { combinedStorage, labelDate, latestAt, number, qualityLabel, timestamp } from '../public/aqua-data.mjs';
import { RESERVOIRS } from '../src/config.mjs';

// DOM integration only: jsdom does not verify layout, map rendering, or browser accessibility.
// Published fixtures and application code are real; network, animation, and time are boundaries.
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const [storage, sar, urban, nisar, html, weather, forecast] = await Promise.all([
  readJson('../public/data/hydrology/storage.json'),
  readJson('../public/data/sar/index.json'),
  readJson('../public/data/urban/index.json'),
  readJson('../public/data/sar/nisar-browse.json'),
  readFile(new URL('../public/aqua.html', import.meta.url), 'utf8'),
  readJson('../public/data/hydrology/weather.json'),
  readJson('../public/data/forecast/index.json'),
]);
const observations = [...storage.observations, ...combinedStorage(storage.observations)];

function fixture(t, markup = '<main id="chart"></main>', { realMap = false } = {}) {
  const errors = [], saved = new Map();
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  // No runScripts/resources option: external scripts, styles, and images never load.
  const dom = new JSDOM(markup, { url: 'http://localhost/', pretendToBeVisual: true, virtualConsole, ...(realMap ? {runScripts:'outside-only'} : {}) });
  const { window } = dom;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const replace = (key, value) => {
    if (!saved.has(key)) saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  };
  replace('window', window);
  replace('document', window.document);
  replace('requestAnimationFrame', window.requestAnimationFrame.bind(window));
  replace('cancelAnimationFrame', window.cancelAnimationFrame.bind(window));
  replace('ResizeObserver', undefined);
  t.after(() => {
    window.dispatchEvent(new window.Event('pagehide'));
    window.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    assert.deepEqual(errors, [], 'application event handlers must not throw in the DOM');
  });
  const query = selector => window.document.querySelector(selector);
  const all = selector => [...window.document.querySelectorAll(selector)];
  const event = (element, type) => element.dispatchEvent(new window.Event(type, { bubbles: true }));
  const click = element => element.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const key = (element, value) => element.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
  return { window, replace, query, all, event, click, key };
}

function chartFixture(t, overrides = {}) {
  const dom = fixture(t);
  const selections = [];
  const chart = createStorageChart(dom.query('#chart'), {
    observations, sources: storage.sources, reservoirs: RESERVOIRS,
    onSelectDate: date => selections.push(date), ...overrides,
  });
  // after hooks run in registration order; close the chart before DOM teardown.
  const destroy = () => chart.destroy();
  return { ...dom, chart, selections, destroy };
}

test('storage chart exposes the real monthly records, official estimates, and independent series toggles', t => {
  const f = chartFixture(t);
  try {
    assert.equal(f.all('.aq-chart-point').length, 48);
    assert.equal(f.all('tbody tr').length, 48);
    assert.equal(f.all('.aq-chart-point.is-estimate').length, 4);
    assert.equal(f.query('[data-chart-range="2022"]').getAttribute('aria-pressed'), 'true');
    assert.match(f.query('table caption').textContent, /millón de metros cúbicos/);
    assert.match(f.query('.aq-chart-gap-note').textContent, /huecos.*sin datos/);
    assert.ok(f.all('.aq-chart-point').every(point => point.getAttribute('role') === 'button' && point.getAttribute('tabindex') === '0'));
    assert.ok(f.all('tbody tr').every(row => /mensual/.test(row.textContent)));

    f.click(f.query('[data-chart-series="combined"]'));
    assert.equal(f.query('[data-chart-series="combined"]').getAttribute('aria-pressed'), 'false');
    assert.equal(f.all('.aq-chart-point').length, 36);
    assert.equal(f.all('tbody tr').length, 36);
    for (const id of ['cerro-prieto', 'la-boca', 'el-cuchillo']) f.click(f.query(`[data-chart-series="${id}"]`));
    assert.equal(f.all('.aq-chart-point').length, 0);
    assert.match(f.query('.aq-chart-empty').textContent, /Elige una presa/);
    assert.equal(f.query('table'), null);
    f.click(f.query('[data-chart-series="combined"]'));
    assert.equal(f.all('.aq-chart-point').length, 12);
    assert.equal(f.all('tbody tr').length, 12);
    assert.ok(f.all('tbody a').every(link => link.rel.includes('noopener') && /^https?:/.test(link.href)));
  } finally { f.destroy(); }
  assert.equal(f.query('.aq-storage-chart'), null);
});

test('Alberto dates, combined volume, cursor, keyboard and accessible table select exact published dates', t => {
  const f = chartFixture(t);
  try {
    f.click(f.query('[data-chart-range="alberto"]'));
    assert.equal(f.all('.aq-chart-point').length, 8);
    assert.equal(f.all('tbody tr').length, 8);
    assert.match(f.query('.aq-chart-story').textContent, /no representa mediciones de los días intermedios/);
    f.chart.setDate('2024-06-25');
    assert.match(f.query('.aq-chart-date-status').textContent, /Fecha explorada:/);
    assert.doesNotMatch(f.query('.aq-chart-date-status').textContent, /Fecha del mapa/);
    assert.equal(f.query('.aq-chart-cursor').getAttribute('visibility'), 'visible');
    assert.equal(f.all('.aq-chart-point.is-selected').length, 4);
    assert.equal(f.query('.aq-chart-inspect-name').textContent, 'Las tres presas');
    assert.match(f.query('.aq-chart-inspect-value strong').textContent, new RegExp(number(1157.19, 3).replace('.', '\\.')));
    const source = storage.sources.find(item => item.id === 'conagua-smn-cyclones-2024');
    assert.ok(f.all('.aq-chart-inspect-sources a').some(link => link.href === source.url));

    const first = f.query('g.aq-chart-point');
    f.key(first, 'Enter');
    f.key(first, ' ');
    assert.deepEqual(f.selections, ['2024-06-25', '2024-06-16', '2024-06-16']);
    first.focus();
    f.key(first, 'ArrowRight');
    assert.equal(f.window.document.activeElement, f.all('g.aq-chart-point')[1]);
    f.click(f.all('tbody button').at(-1));
    assert.equal(f.selections.at(-1), '2024-06-25');

    f.chart.setDate('2026-10-12');
    assert.equal(f.query('.aq-chart-cursor').getAttribute('visibility'), 'hidden');
    assert.match(f.query('.aq-chart-date-status').textContent, /Fuera de este período/);
    f.click(f.query('.aq-chart-date-status [data-chart-range="archive"]'));
    assert.equal(f.all('tbody tr').length, observations.length);
    assert.equal(f.query('.aq-chart-cursor').getAttribute('visibility'), 'visible');
    f.chart.setRange('2022');
    f.chart.setDate('2022-09');
    assert.equal(f.query('.aq-chart-quality').textContent, qualityLabel('estimated'));
    assert.match(f.query('.aq-chart-inspect-sources').textContent, /no especifica el día/);
    f.chart.setRange('all');
    assert.equal(f.query('.aq-chart-ranges [data-chart-range="archive"]').getAttribute('aria-pressed'), 'true');
    assert.throws(() => f.chart.setRange('invented'), /Unknown storage chart range/);
  } finally { f.destroy(); }
});

test('rendered storage lines break at unavailable records and long gaps, retaining nulls in the table', t => {
  const row = (date, value, quality = 'observed') => ({ date, value, quality, areaId: 'cerro-prieto', variable: 'storage', unit: 'hm3', sourceId: 'fixture' });
  const f = chartFixture(t, {
    observations: [row('2024-01-01', 1), row('2024-01-02', null, 'unavailable'), row('2024-01-03', 3), row('2024-04-01', 4), row('2024-04-02', 5, 'estimated')],
    sources: [{ id: 'fixture', title: '<script>unsafe</script>', url: 'javascript:alert(1)' }],
  });
  try {
    f.chart.setRange('all');
    assert.equal(f.all('.aq-chart-point').length, 4);
    assert.equal(f.all('tbody tr').length, 5);
    assert.equal(f.all('.aq-chart-line').length, 1, 'only the two adjacent April observations can be connected');
    assert.ok(f.query('.aq-chart-line').classList.contains('is-estimate'));
    assert.equal(f.all('tbody tr')[1].children[2].textContent, '—');
    assert.match(f.all('tbody tr')[1].textContent, /No disponible/);
    assert.equal(f.all('script, a[href^="javascript:"]').length, 0);
    assert.match(f.query('tbody').textContent, /<script>unsafe<\/script>/);
    assert.equal(f.all('tbody button')[1].disabled, true, 'an unavailable table row documents a gap, not a selectable observation');
    f.click(f.all('tbody button')[1]);
    assert.deepEqual(f.selections, [], 'a missing record must not produce an observation selection');
    assert.equal(f.all('.aq-chart-point.is-selected').length, 0);
  } finally { f.destroy(); }
});

let controllerInstance = 0;
async function controllerFixture(t, { realMap = false, officialContextUnavailable = false, search = '' } = {}) {
  const f = fixture(t, html, {realMap});
  f.window.history.replaceState(null, '', '/aqua.html' + search);
  const requests = [], timers = new Map();
  let nextTimer = 0;
  const responses = new Map([
    ['/api/reservoirs', RESERVOIRS], ['/data/hydrology/storage.json', storage],
    ['/data/sar/index.json', sar], ['/data/urban/index.json', urban],
    ['/data/sar/nisar-browse.json', nisar],
    ['/data/hydrology/weather.json', weather], ['/data/forecast/index.json', forecast],
    ['/data/forecast/official-context.json', {}],
  ]);
  f.replace('fetch', async path => {
    requests.push(path);
    if(officialContextUnavailable && path==='/data/forecast/official-context.json') return new Response(null,{status:503});
    if(realMap && !responses.has(path) && path.startsWith('/data/')) return new Response(await readFile(new URL(`../public${path}`,import.meta.url)),{headers:{'Content-Type':'application/json'}});
    assert.ok(responses.has(path), `unexpected network request: ${path}`);
    return new Response(JSON.stringify(responses.get(path)), { headers: { 'Content-Type': 'application/json' } });
  });
  f.replace('setInterval', (callback, delay) => { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; });
  f.replace('clearInterval', id => timers.delete(id));
  if(realMap){
    f.window.SVGSVGElement.prototype.createSVGRect=()=>({});
    f.window.eval(await readFile(new URL('../node_modules/leaflet/dist/leaflet.js',import.meta.url),'utf8'));
    const element=f.query('#aqua-map');
    Object.defineProperties(element,{clientWidth:{value:900},clientHeight:{value:600}});
    element.getBoundingClientRect=()=>({width:900,height:600,top:0,left:0,bottom:600,right:900,x:0,y:0});
    f.replace('ResizeObserver',class{observe(){}disconnect(){}});
  }
  // Without realMap, deliberately omit L to exercise the chart/data fallback.
  await import(`${new URL('../public/aqua.mjs', import.meta.url).href}?dom-test=${++controllerInstance}`);
  for (let i = 0; i < 50 && !f.query('#app-status').dataset.fullStatus && !/No se pudo iniciar/.test(f.query('#app-status').textContent); i++) await new Promise(setImmediate);
  assert.match(f.query('#app-status').dataset.fullStatus ?? '', /registros oficiales/);
  assert.equal(f.query('#app-status').classList.contains('error'), false);
  return { ...f, requests, timers };
}

test('controller opens an actual selected-reservoir acquisition with only real years and dates', async t=>{
  const f=await controllerFixture(t);
  assert.equal(f.query('#map-error').hidden,false);
  assert.match(f.query('#map-error').textContent,/Leaflet/);
  assert.equal(f.query('#timeline-mode').value,'radar');
  assert.deepEqual([...f.query('#timeline-mode').options].map(o=>o.value),['radar','nisar','urban','storage']);
  assert.deepEqual([...f.query('#timeline-year').options].map(o=>o.value),['2015','2018','2020','2022','2024','2025','2026']);
  const latest=sar.observations.filter(row=>row.areaId==='la-boca').sort((a,b)=>timestamp(a)-timestamp(b)).at(-1);
  const actual=sar.observations.filter(row=>row.areaId==='la-boca'&&row.date.startsWith(latest.date.slice(0,4)));
  assert.deepEqual([...f.query('#observation-date').options].map(o=>o.value),actual.map(row=>row.date));
  assert.equal(f.query('#observation-date').value,actual.at(-1).date);
  assert.equal(f.query('#timeline-date').textContent,labelDate(actual.at(-1).date));
  assert.equal(f.query('#requested-date'),null);
  assert.ok(f.query('[data-forecast-control="horizon"]'));
  assert.equal(f.requests.length,8);
  for(const source of [...storage.sources,...sar.sources,...urban.sources,...nisar.sources]) if(source.url) assert.ok(f.all('#source-list a').some(link=>link.href===source.url));
});

test('explorer comparison and scan survive an urban detour, both return links follow edits', async t=>{
  const search='?area=la-boca&date=2022-07-20&compare=2022-01-09&view=radar&divider=28&swipe=off&hidden=earlier&lang=en&topic=rain';
  const f=await controllerFixture(t,{search,realMap:true});
  const back=()=>new URL(f.query('#return-investigation').href).searchParams;
  const original=Object.fromEntries(new URLSearchParams(search));
  const verify=()=>{
    assert.match(f.query('#observation-date').value,/^2022-07-20T/);
    assert.match(f.query('#before-date').value,/^2022-01-09T/);
    assert.equal(f.query('#compare-button').getAttribute('aria-pressed'),'true');
    assert.equal(f.query('#compare-divider').value,'28');
    assert.equal(f.query('#radar-details').open,true);
    const july=sar.observations.find(row=>row.areaId==='la-boca' && row.date.startsWith('2022-07-20'));
    assert.equal(f.query('#radar-preview-image').getAttribute('src'),july.assets.radarImage);
    assert.deepEqual(Object.fromEntries(back()),original);
  };
  verify();
  f.click(f.query('#explore-city-story'));
  f.click(f.query('#compare-button'));
  f.query('#compare-divider').value='82'; f.event(f.query('#compare-divider'),'input');
  assert.deepEqual(Object.fromEntries(back()),original);
  f.click(f.query('#explore-water-story'));
  verify();
  const earlier=f.query('#before-date');
  earlier.value=earlier.options[1].value; f.event(earlier,'change');
  assert.equal(back().get('compare'),earlier.value.slice(0,10));
  f.query('#compare-divider').value='0'; f.event(f.query('#compare-divider'),'input');
  f.query('#radar-details').open=false; f.event(f.query('#radar-details'),'toggle');
  f.click(f.query('#compare-button'));
  assert.deepEqual(Object.fromEntries(back()),{...original,compare:'none',divider:'0',view:'satellite'});
  assert.equal(f.query('#back-to-explorer').href,f.query('#return-investigation').href);
});

test('future comparison is discarded and storage precision and quality are accessible', async t=>{
  const f=await controllerFixture(t,{search:'?area=la-boca&date=2022-01-09&compare=2022-07-20'});
  assert.equal(f.query('#compare-button').getAttribute('aria-pressed'),'false');
  assert.equal(new URL(f.query('#back-to-explorer').href).searchParams.get('compare'),'none');
  assert.equal(f.query('#hero-storage-value').textContent,'13.81');
  const card=()=>f.query('.reservoir-card[data-area="la-boca"]');
  assert.equal(card().querySelector('.card-volume').textContent,'13.81 hm³');
  assert.match(card().textContent,/13\.81 hm³.*9 ene 2022/);
  assert.match(card().getAttribute('aria-description'),/Registro publicado/);
  const date=f.query('#observation-date');
  date.value=[...date.options].find(o=>o.value.startsWith('2022-07-20')).value; f.event(date,'change');
  assert.match(card().textContent,/3\.2 hm³.*jun 2022/);
  assert.match(card().getAttribute('aria-description'),/día no especificado/);
});

test('changing reservoir preserves both radar days when acquisition seconds differ', async t=>{
  const f=await controllerFixture(t,{search:'?area=la-boca&date=2026-11-03&compare=2026-07-18'});
  f.click(f.query('.reservoir-card[data-area="cerro-prieto"]'));
  const actual=day=>sar.observations.find(row=>row.areaId==='cerro-prieto' && row.date.startsWith(day)).date;
  assert.equal(f.query('#observation-date').value,actual('2026-11-03'));
  assert.equal(f.query('#before-date').value,actual('2026-07-18'));
  assert.equal(f.query('#compare-button').getAttribute('aria-pressed'),'true');
  const date=f.query('#observation-date');
  date.value=actual('2026-07-18'); f.event(date,'change');
  assert.equal(f.query('#compare-button').getAttribute('aria-pressed'),'false');
  f.click(f.query('.reservoir-card[data-area="la-boca"]'));
  assert.match(f.query('#observation-date').value,/^2026-07-18T/);
  assert.notEqual(f.query('#observation-date').value,actual('2026-07-18'));
});

test('forecast remains usable when the optional official context is unavailable',async t=>{
  const f=await controllerFixture(t,{officialContextUnavailable:true});
  assert.ok(f.requests.includes('/data/forecast/official-context.json'));
  assert.ok(f.query('[data-forecast-control="horizon"]'));
  assert.equal(f.query('[data-forecast-mode="current"]').getAttribute('aria-pressed'),'true');
  assert.doesNotMatch(f.query('#forecast-module').textContent,/No se pudo cargar|No se generan resultados de reemplazo/);
});

test('unsupported dates cannot enter the map timeline and selecting a real year exposes only its acquisitions',async t=>{
  const f=await controllerFixture(t),year=f.query('#timeline-year'),exact=f.query('#observation-date');
  const initial=exact.value;
  year.value='1995';f.event(year,'change');
  assert.equal(exact.value,initial);
  exact.value='2022-06-01';f.event(exact,'change');
  assert.equal(f.query('#timeline-date').textContent,labelDate(initial));
  year.value='2025';f.event(year,'change');
  const actual=sar.observations.filter(row=>row.areaId==='la-boca'&&row.date.startsWith('2025'));
  assert.deepEqual([...exact.options].map(o=>o.value),actual.map(row=>row.date));
  assert.equal(exact.value,actual[0].date);
  assert.match(f.query('#surface-date').textContent,/16 jul 2025/);
  assert.equal(f.query('[data-forecast-mode="current"]').getAttribute('aria-pressed'),'true');
  const latestOfficial=latestAt(storage.observations.filter(row=>row.quality==='observed'),'la-boca','storage',new Date().toISOString().slice(0,10));
  assert.equal(f.query('[data-forecast-anchor]').textContent,labelDate(latestOfficial.date));
});

test('NISAR dates follow the selected reservoir and a single processed view cannot autoplay',async t=>{
  const f=await controllerFixture(t),mode=f.query('#timeline-mode');
  mode.value='nisar';f.event(mode,'change');
  for(const id of ['la-boca','cerro-prieto','el-cuchillo']){
    f.click(f.query(`[data-area="${id}"]`));
    const actual=nisar.layers.find(row=>row.areaId===id);
    assert.equal(mode.value,'nisar');
    assert.deepEqual([...f.query('#observation-date').options].map(o=>o.value),[actual.date]);
    assert.equal(f.query('#surface-date').textContent,`Fecha efectiva: ${labelDate(actual.date)} · UTC`);
    assert.equal(f.query('#play-button').disabled,true);
    assert.equal(f.query('#compare-button').disabled,true);
    assert.equal(f.query('#layer-water').disabled,true);
    assert.match(f.query('#surface-value').textContent,/GCOV\s*RGB/);
    assert.doesNotMatch(f.query('#surface-value').textContent,/km²|hm³/);
    assert.ok(f.all('#layer-source a').some(link=>link.getAttribute('href')===actual.metadata));
  }
  f.query('#layer-nisar').checked=false;f.event(f.query('#layer-nisar'),'change');
  assert.equal(f.query('#layer-nisar').checked,false,'a user can hide the NISAR visual without changing its catalog');
  assert.equal(mode.value,'nisar');
  f.query('#layer-nisar').checked=true;f.event(f.query('#layer-nisar'),'change');
  assert.equal(f.query('#layer-nisar').checked,true);
});

test('entering NISAR renders its real Leaflet layer and explicit hiding survives reservoir and date changes',async t=>{
  const f=await controllerFixture(t,{realMap:true}),mode=f.query('#timeline-mode'),toggle=f.query('#layer-nisar');
  const images=()=>f.all('#aqua-map .leaflet-nisar-pane img');
  assert.equal(f.query('#map-error').hidden,true,'real Leaflet controller initializes');
  assert.equal(images().length,0);
  mode.value='nisar';f.event(mode,'change');
  const boca=nisar.layers.find(row=>row.areaId==='la-boca');
  assert.equal(toggle.checked,true,'entering the layer activates its checkbox');
  assert.equal(images().length,1,'the controller passes an enabled NISAR layer to map.update');
  assert.ok(images()[0].src.endsWith(boca.url));
  toggle.checked=false;f.event(toggle,'change');assert.equal(images().length,0);
  f.click(f.query('[data-area="cerro-prieto"]'));
  assert.equal(toggle.checked,false);assert.equal(images().length,0);
  f.event(f.query('#observation-date'),'change');
  assert.equal(toggle.checked,false,'choosing another real date within NISAR preserves explicit hiding');
  assert.equal(images().length,0);
  toggle.checked=true;f.event(toggle,'change');
  const prieto=nisar.layers.find(row=>row.areaId==='cerro-prieto');
  assert.equal(images().length,1);assert.ok(images()[0].src.endsWith(prieto.url));
  mode.value='storage';f.event(mode,'change');
  assert.equal(images().length,0);assert.equal(toggle.checked,false);
  mode.value='nisar';f.event(mode,'change');
  assert.equal(toggle.checked,true);assert.equal(images().length,1,'re-entering NISAR after another layer activates it again');
});

test('urban CTA selects a real epoch and A/B comparison reports the actual estimated change',async t=>{
  const f=await controllerFixture(t);
  f.click(f.query('#explore-city-story'));
  assert.equal(f.query('#timeline-mode').value,'urban');
  assert.equal(f.query('#timeline-date').textContent,'2020');
  assert.deepEqual([...f.query('#timeline-year').options].map(o=>o.value),['1975','1980','1985','1990','1995','2020']);
  assert.equal(f.query('#selected-name').textContent,'Monterrey');
  assert.equal(f.query('#reservoir-cards').hidden,true);
  assert.equal(f.query('#reservoir-cards-note').hidden,true);
  assert.equal(f.query('#entender').hidden,true);
  assert.equal(f.query('#nav-understand').getAttribute('href'),'#ciudad');
  for(const id of ['pronostico','acciones','advanced-analysis'])assert.equal(f.query(`#${id}`).hidden,false);
  assert.equal(f.query('#water-layer-control').hidden,true);
  assert.equal(f.query('#urban-layer-control').hidden,false);
  assert.match(f.query('#map-legend').textContent,/Verde.*GHSL.*2026/);
  f.click(f.query('#compare-button'));
  assert.equal(f.query('#compare-controls').hidden,false);
  assert.deepEqual([...f.query('#before-date').options].map(o=>o.value),['1975','1980','1985','1990','1995']);
  const first=urban.observations.find(row=>row.date==='1975'),last=urban.observations.find(row=>row.date==='2020');
  assert.match(f.query('#urban-comparison-change').textContent,/Monterrey en 1975 vs. Monterrey en 2020/);
  assert.ok(f.query('#urban-comparison-change').textContent.includes(number(last.value-first.value,1)));
  assert.equal(f.query('.map-evolution').getAttribute('href'),'#ciudad');
  f.query('#timeline-year').value='1995';f.event(f.query('#timeline-year'),'change');
  assert.equal(f.query('#surface-date').textContent,'Época nominal: 1995');
  assert.equal(f.query('#surface-empty').hidden,true);
  f.click(f.query('#explore-water-story'));
  assert.equal(f.query('#timeline-mode').value,'radar');
  assert.equal(f.query('#reservoir-cards').hidden,false);
  assert.equal(f.query('#reservoir-cards-note').hidden,false);
  assert.equal(f.query('#entender').hidden,false);
  assert.equal(f.query('#nav-understand').getAttribute('href'),'#entender');
  assert.ok(sar.observations.some(row=>row.areaId==='la-boca'&&row.date===f.query('#observation-date').value));
  assert.equal(f.query('#layer-urban').disabled,true);
});

test('water-history links restore the visible storage chart from the urban view',async t=>{
  const f=await controllerFixture(t);
  f.click(f.query('#explore-city-story'));
  const links=f.all('a[href="#entender"]');
  assert.ok(links.includes(f.query('.city-water-context > a')),'the city water-context link is covered');
  assert.ok(links.some(link=>link.textContent.includes('Ver la historia del volumen')),'the hero history link is also covered');
  f.click(f.query('#nav-understand'));f.click(f.query('.map-evolution'));
  assert.equal(f.query('#timeline-mode').value,'urban','urban navigation still opens the city explanation');
  let scrolls=0;
  f.query('#entender').scrollIntoView=()=>{
    assert.equal(f.query('#entender').hidden,false,'restore the destination before scrolling');
    scrolls++;
  };
  for(const link of links){
    f.click(f.query('#explore-city-story'));
    assert.equal(f.query('#entender').hidden,true);
    const click=new f.window.MouseEvent('click',{bubbles:true,cancelable:true});link.dispatchEvent(click);
    assert.equal(click.defaultPrevented,true,'handle the formerly hidden destination');
    assert.equal(f.query('#timeline-mode').value,'radar');
    assert.equal(f.query('#entender').hidden,false);
    assert.equal(f.query('#reservoir-cards').hidden,false);
    assert.equal(f.query('#storage-chart [data-chart-range="archive"]').getAttribute('aria-pressed'),'true');
    assert.ok(f.all('#storage-chart .aq-chart-point').length>0);
    assert.ok(sar.observations.some(row=>row.areaId==='la-boca'&&row.date===f.query('#observation-date').value));
    assert.equal(f.window.document.body.dataset.experience,'basic');
  }
  assert.equal(scrolls,links.length);
  const normalClick=new f.window.MouseEvent('click',{bubbles:true,cancelable:true});links[0].dispatchEvent(normalClick);
  assert.equal(normalClick.defaultPrevented,false,'ordinary water-view links retain native navigation');
});

test('official storage dates preserve monthly precision and never claim matching radar water',async t=>{
  const f=await controllerFixture(t);
  f.click(f.query('#experience-toggle'));
  f.click(f.query('#story-alberto'));
  assert.equal(f.query('#timeline-mode').value,'storage');
  assert.equal(f.query('#observation-date').value,'2024-06-25');
  assert.equal(f.query('#surface-title').textContent,'Volumen oficial almacenado');
  assert.match(f.query('#surface-value').textContent,/hm³/);
  assert.match(f.query('#map-observation-status').textContent,/sin máscara de agua/);
  assert.equal(f.query('#layer-water').disabled,true);
  assert.equal(f.query('#layer-radar').disabled,true);
  assert.equal(f.query('#layer-nisar').checked,false);
  assert.equal(f.query('#compare-button').disabled,true);
  f.query('#observation-date').value='2024-06';f.event(f.query('#observation-date'),'change');
  assert.match(f.query('#surface-date').textContent,/jun 2024.*día no especificado/);
  for(const card of f.all('#reservoir-cards button'))assert.match(card.querySelector('.card-date').textContent,/día no especificado/);
});

test('rejected radar remains a real selectable acquisition without a fabricated water area',async t=>{
  const f=await controllerFixture(t);
  f.click(f.query('[data-area="cerro-prieto"]'));
  f.query('#timeline-year').value='2022';f.event(f.query('#timeline-year'),'change');
  const failed=sar.observations.find(row=>row.areaId==='cerro-prieto'&&row.date.startsWith('2022-07-20'));
  f.query('#observation-date').value=failed.date;f.event(f.query('#observation-date'),'change');
  assert.equal(f.query('#surface-value').textContent,'');
  assert.equal(f.query('#surface-value').closest('.area-metric').hidden,true);
  assert.equal(f.query('#surface-date').hidden,false);
  assert.ok(f.query('#surface-date').textContent.includes(labelDate(failed.date)));
  assert.equal(f.query('#surface-quality').textContent,qualityLabel('failed_quality'));
  assert.match(f.query('#surface-empty').textContent,/no permite medir/);
  assert.match(f.query('#layer-source').textContent,/la máscara y su área no se muestran como agua/);
  assert.match(f.query('#map-legend').textContent,/Radar original.*sin medición fiable/);
  assert.match(f.query('#map-quality-note').textContent,/Radar original.*sin medición fiable/);
});

test('basic chart selections preserve the active radar acquisition while inspecting official dates',async t=>{
  const f=await controllerFixture(t),initial=f.query('#observation-date').value;
  assert.equal(f.window.document.body.dataset.experience,'basic');
  assert.ok(f.query('#timeline-mode').closest('[data-advanced]'));
  f.click(f.query('#storage-chart [data-chart-range="alberto"]'));
  f.click(f.query('#storage-chart tbody button'));
  assert.equal(f.query('#timeline-mode').value,'radar');
  assert.equal(f.query('#observation-date').value,initial);
  assert.match(f.query('.aq-chart-inspect-value').textContent,/16 jun 2024/);
  const period=f.query('[data-multi="period"]');period.value='2024';f.event(period,'change');
  const point=f.query('[data-multi-point="2024-06-16"]');assert.ok(point);f.click(point);
  assert.equal(f.query('#timeline-mode').value,'radar');
  assert.equal(f.query('#observation-date').value,initial);
  assert.equal(f.query('#layer-water').disabled,false);
  f.click(f.query('#story-alberto'));
  assert.equal(f.query('#timeline-mode').value,'radar');
  assert.equal(f.query('#observation-date').value,initial);
  assert.match(f.query('.aq-chart-inspect-value').textContent,/25 jun 2024/);
});

test('advanced chart selections may change source and basic mode preserves an explicit expert choice',async t=>{
  const f=await controllerFixture(t);
  f.click(f.query('#experience-toggle'));
  f.click(f.query('#storage-chart [data-chart-range="alberto"]'));
  assert.equal(f.query('#timeline-mode').value,'storage');
  assert.equal(f.query('#observation-date').value,'2024-06-25');
  f.click(f.query('#experience-toggle'));
  assert.equal(f.query('#timeline-mode').value,'storage');
  f.click(f.query('#storage-chart tbody button'));
  assert.equal(f.query('#observation-date').value,'2024-06-16','an exact date in the active catalog can synchronize in basic mode');
  f.click(f.query('#experience-toggle'));
  f.click(f.query('#explore-water-story'));
  const period=f.query('[data-multi="period"]');period.value='2024';f.event(period,'change');
  assert.equal(f.query('#timeline-mode').value,'storage');
  assert.equal(f.query('#observation-date').value,'2024-06-25');
});

test('latest-record CTA opens the official chart while retaining the radar map view',async t=>{
  const f=await controllerFixture(t);
  f.query('#timeline-year').value='2025';f.event(f.query('#timeline-year'),'change');
  const initial=f.query('#observation-date').value;
  let scrolled=false;f.query('#entender').scrollIntoView=()=>{scrolled=true;};
  f.click(f.query('#latest-evidence'));
  const latest=latestAt(storage.observations.filter(row=>row.quality==='observed'),'la-boca','storage',new Date().toISOString().slice(0,10));
  assert.equal(f.query('#timeline-mode').value,'radar');
  assert.equal(f.query('#observation-date').value,initial);
  assert.equal(f.query('#storage-chart [data-chart-range="archive"]').getAttribute('aria-pressed'),'true');
  assert.ok(f.query('.aq-chart-inspect-value').textContent.includes(labelDate(latest.date)));
  assert.equal(scrolled,true);
  assert.equal(f.query('#layer-water').disabled,false);
  f.click(f.query('#explore-city-story'));
  f.click(f.query('#latest-evidence'));
  assert.equal(f.query('#timeline-mode').value,'radar');
  assert.equal(f.query('#entender').hidden,false);
  assert.ok(sar.observations.some(row=>row.areaId==='la-boca'&&row.date===f.query('#observation-date').value));
  assert.ok(f.query('.aq-chart-inspect-value').textContent.includes(labelDate(latest.date)));
});

test('switching away from radar clears a pending original-image load and returning recovers the exact acquisition',async t=>{
  const f=await controllerFixture(t),details=f.query('#radar-details');
  details.open=true;f.event(details,'toggle');
  const initial=sar.observations.find(row=>row.areaId==='la-boca'&&row.date===f.query('#observation-date').value);
  assert.equal(f.query('#radar-preview-image').getAttribute('src'),initial.assets.radarImage);
  f.click(f.query('#explore-city-story'));
  const image=f.query('#radar-preview-image');f.event(image,'load');
  assert.equal(image.hidden,true);assert.equal(image.hasAttribute('src'),false);
  f.click(f.query('#explore-water-story'));
  const actual=sar.observations.find(row=>row.areaId==='la-boca'&&row.date===f.query('#observation-date').value);
  assert.equal(image.getAttribute('src'),actual.assets.radarImage);
  Object.defineProperties(image,{complete:{configurable:true,get:()=>true},naturalWidth:{configurable:true,get:()=>100},currentSrc:{configurable:true,get:()=>image.src}});
  f.event(image,'load');assert.equal(image.hidden,false);
  assert.ok(image.alt.includes(labelDate(actual.date)));
});

test('playback visits actual acquisitions only, pauses on manual input and stops at the last record',async t=>{
  const f=await controllerFixture(t),timeline=f.query('#master-timeline'),play=f.query('#play-button');
  assert.equal(timeline.value,timeline.max,'opening acquisition is the latest one');
  f.click(play);
  assert.equal(timeline.value,'0','starting at the latest acquisition restarts at the first real acquisition');
  assert.equal(f.timers.size,1);
  f.click(play);assert.equal(f.timers.size,0);
  timeline.value='0';f.event(timeline,'input');f.click(play);
  assert.equal(f.timers.size,1);
  const dates=sar.observations.filter(row=>row.areaId==='la-boca').map(row=>row.date).sort((a,b)=>timestamp(a)-timestamp(b));
  for(let i=1;i<dates.length;i++){
    [...f.timers.values()][0].callback();
    assert.equal(f.query('#observation-date').value,dates[i]);
    assert.equal(f.query('#timeline-date').textContent,labelDate(dates[i]));
  }
  assert.equal(f.timers.size,0);
  timeline.value='0';f.event(timeline,'input');f.click(play);
  f.query('#timeline-year').value='2022';f.event(f.query('#timeline-year'),'change');
  assert.equal(f.timers.size,0);
  f.click(play);Object.defineProperty(f.window.document,'hidden',{configurable:true,value:true});f.event(f.window.document,'visibilitychange');
  assert.equal(f.timers.size,0);
  f.click(play);f.window.dispatchEvent(new f.window.Event('pagehide'));assert.equal(f.timers.size,0);
});

test('focused reservoir cards retain keyboard focus and reconfigure the exact observation catalog',async t=>{
  const f=await controllerFixture(t);
  for(const id of ['cerro-prieto','el-cuchillo']){
    const button=f.query(`[data-area="${id}"]`);button.focus();f.click(button);
    assert.equal(f.window.document.activeElement,f.query(`[data-area="${id}"]`));
    assert.equal(f.query(`[data-area="${id}"]`).getAttribute('aria-pressed'),'true');
    assert.ok(sar.observations.some(row=>row.areaId===id&&row.date===f.query('#observation-date').value));
  }
});

test('forecast controls update contextual advice while retaining the selected user profile',async t=>{
  const f=await controllerFixture(t);f.click(f.query('[data-advisory-profile="farmer"]'));
  const horizon=f.query('[data-forecast-control="horizon"]');horizon.value='90';f.event(horizon,'change');
  const scenario=f.query('[data-forecast-control="scenario"]');scenario.value='historical_low';f.event(scenario,'change');
  assert.equal(f.query('[data-advisory-profile="farmer"]').getAttribute('aria-pressed'),'true');
  assert.match(f.query('#advisory-module').textContent,/90 días/);
  assert.ok(f.query('[data-advisory-card="irrigation-plan-review"]'));
  assert.match(f.query('[data-forecast-value]').textContent,/hm³/);
  f.click(f.query('[data-area="el-cuchillo"]'));
  assert.equal(f.query('[data-forecast-control="reservoir"]').value,'el-cuchillo');
  f.click(f.query('[data-advisory-profile="citizen"]'));assert.ok(f.query('[data-advisory-card="household-loss-review"]'));
});
