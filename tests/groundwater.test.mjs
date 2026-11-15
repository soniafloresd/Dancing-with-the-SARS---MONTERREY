import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { createGroundwater, groundwaterBalance } from '../public/aqua-groundwater.mjs';

// Synthetic geometry is a DOM-test boundary, never an application data source.
const feature = (id, name, x) => ({ type: 'Feature', properties: { id, name }, geometry: { type: 'Polygon', coordinates: [[[x,25],[x+.2,25],[x+.2,25.2],[x,25.2],[x,25]]] } });
const geometry = { type: 'FeatureCollection', features: [feature('1906','Área Metropolitana de Monterrey',-100.4),feature('1905','Acuífero de prueba',-100.8),feature('1998','Sin balance de prueba',-101.1)] };
const record = { id:'1906',name:'Área Metropolitana de Monterrey',rechargeHm3Year:143.7,naturalDischargeHm3Year:45.8,extractionHm3Year:110.285534,availabilityHm3Year:-12.385534,publicationDate:'2024',repdaCutoffDate:'2022-12-30',sourceUrl:'https://sigagis.conagua.gob.mx/gas1/Edos_Acuiferos_18/nleon/DR_1906.pdf' };
const index = { records:[record,{...record,id:'1905',name:'Acuífero de prueba',availabilityHm3Year:5},{...record,id:'1999',name:'Sin geometría de prueba',availabilityHm3Year:null}],geometrySource:{title:'Límites oficiales',url:'https://www.conagua.gob.mx/',publicationDate:'2023-11-09'},sources:[{title:'CONAGUA',url:record.sourceUrl}] };
const leafletScript = await readFile(new URL('../node_modules/leaflet/dist/leaflet.js',import.meta.url),'utf8');

async function fixture(t,{realMap=true,fetcher}={}) {
  const errors=[],requests=[],maps=[],virtualConsole=new VirtualConsole();
  virtualConsole.on('jsdomError',error=>errors.push(error));
  const dom=new JSDOM('<main id="fixture"></main>',{url:'http://localhost/',pretendToBeVisual:true,runScripts:'outside-only',virtualConsole});
  const {window}=dom,container=window.document.getElementById('fixture');
  if(realMap){
    window.SVGSVGElement.prototype.createSVGRect=()=>({});window.eval(leafletScript);
    const createMap=window.L.map;
    window.L.map=(...args)=>{const map=createMap(...args);maps.push(map);return map;};
  }
  const source=fetcher??(async url=>new Response(JSON.stringify(url.endsWith('.geojson')?geometry:index),{headers:{'Content-Type':'application/json'}}));
  const explorer=createGroundwater(container,{leaflet:window.L,fetcher:async url=>{requests.push(url);return source(url);}});
  const map=container.querySelector('[data-gw-map]');
  Object.defineProperties(map,{clientWidth:{value:800},clientHeight:{value:510}});
  map.getBoundingClientRect=()=>({width:800,height:510,top:0,left:0,bottom:510,right:800,x:0,y:0});
  t.after(()=>{explorer.destroy();window.close();assert.deepEqual(errors,[]);});
  await explorer.ready;
  const query=selector=>container.querySelector(selector),all=selector=>[...container.querySelectorAll(selector)];
  const click=element=>element.dispatchEvent(new window.MouseEvent('click',{bubbles:true,cancelable:true}));
  const layers=()=>{const result=[];maps.at(-1)?.eachLayer(layer=>result.push(layer));return result;};
  return {window,container,explorer,requests,query,all,click,layers,map:maps.at(-1)};
}

test('groundwater balance preserves reported values and never replaces missing values with zero or a calculated estimate',()=>{
  assert.equal(groundwaterBalance(record).value,-12.385534);
  assert.equal(groundwaterBalance(record).key,'deficit');
  assert.equal(groundwaterBalance({availabilityHm3Year:0}).key,'balanced');
  assert.equal(groundwaterBalance({availabilityHm3Year:1}).key,'positive');
  for(const value of [null,undefined,NaN,'12',Infinity])assert.equal(groundwaterBalance({...record,availabilityHm3Year:value}).key,'unavailable');
});

test('real Leaflet selects Monterrey, names the selected zone and preserves map keyboard selection over a continuous basemap',async t=>{
  const f=await fixture(t);
  assert.equal(f.query('[data-gw-select]').value,'1906');
  assert.equal(f.all('.leaflet-overlay-pane path').length,3);
  const tiles=f.layers().filter(layer=>layer instanceof f.window.L.TileLayer);
  assert.ok(tiles.length>0,'a tiled basemap extends beyond the local Monterrey image');
  for(const layer of tiles)assert.ok(!layer.options.bounds,'the basemap is not clipped to the local satellite crop');
  assert.equal(f.all('.leaflet-gw-context-pane img').length,0,'the local crop no longer limits the default map background');
  assert.match(f.query('[data-gw-zone]').textContent,/Área Metropolitana de Monterrey.*1906/);
  assert.match(f.query('[data-gw-zone-id="1906"]').textContent,/Área Metropolitana de Monterrey/);
  assert.ok(f.query('.leaflet-control-scale'));
  assert.match(f.query('[data-gw-availability]').textContent,/-12\.386.*hm³\/año/);
  assert.match(f.query('.gw-state').textContent,/Déficit/);
  assert.match(f.query('.gw-explanation').textContent,/no mide cuánta agua permanece/);
  assert.ok(f.query('.gw-publication a').href.endsWith('DR_1906.pdf'));
  assert.match(f.query('[data-gw-cutoff]').textContent,/30 dic 2022/);
  const other=f.query('path[aria-label="Seleccionar acuífero Acuífero de prueba"]');
  other.dispatchEvent(new f.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  assert.equal(f.query('[data-gw-select]').value,'1905');
  assert.equal(other.getAttribute('aria-pressed'),'true');
  assert.match(f.query('[data-gw-zone]').textContent,/Acuífero de prueba.*1905/);
  assert.match(f.query('[data-gw-zone-id="1905"]').textContent,/Acuífero de prueba/);
  assert.match(f.query('.gw-state').textContent,/positiva/);
  assert.equal(f.query('[data-gw-all]').disabled,false);f.click(f.query('[data-gw-all]'));
  assert.equal(f.query('[data-gw-select]').value,'1905','view-all changes the extent without changing the balance');
  assert.match(f.query('[data-gw-zone-id="1905"]').textContent,/Acuífero de prueba/,'the selected name survives view-all collision filtering');
  const control=f.query('[data-gw-select]');control.value='1906';control.dispatchEvent(new f.window.Event('change',{bubbles:true}));
  assert.match(f.query('[data-gw-zone]').textContent,/Área Metropolitana de Monterrey.*1906/);
  assert.equal(other.getAttribute('aria-pressed'),'false');
  assert.equal(f.all('path[aria-pressed="true"]').length,1);
  assert.equal(f.container.getAttribute('aria-busy'),'false');
  assert.equal(f.requests.length,2);
});

test('missing balance and missing geometry remain independent without fabricated quantities',async t=>{
  const f=await fixture(t);
  assert.equal(f.explorer.select('1998'),true);
  assert.match(f.query('[data-gw-availability]').textContent,/No publicado/);
  assert.doesNotMatch(f.query('[data-gw-availability]').textContent,/hm³|0/);
  assert.match(f.query('[data-gw-map-status]').textContent,/Selecciona.*límite/);
  assert.equal(f.explorer.select('1999'),true);
  assert.match(f.query('[data-gw-map-status]').textContent,/No tenemos un límite oficial/);
  assert.match(f.query('.gw-components').textContent,/143\.7/,'available source components remain visible');
  assert.match(f.query('[data-gw-availability]').textContent,/No publicado/,'do not infer balance from components');
  assert.equal(f.explorer.select('invented'),false);
});

test('failed data requests expose a retry, and a successful retry restores the explorer',async t=>{
  let failing=true;
  const f=await fixture(t,{fetcher:async url=>failing?new Response(null,{status:503}):new Response(JSON.stringify(url.endsWith('.geojson')?geometry:index))});
  assert.equal(f.query('[data-gw-select]').disabled,true);
  assert.equal(f.query('[data-gw-retry]').hidden,false);
  assert.match(f.query('[data-gw-load]').textContent,/No se pudo cargar el balance.*No se pudieron cargar los límites/);
  assert.equal(f.container.getAttribute('aria-busy'),'false');
  failing=false;await f.explorer.reload();
  assert.equal(f.query('[data-gw-select]').disabled,false);
  assert.equal(f.query('[data-gw-select]').value,'1906');
  assert.equal(f.query('[data-gw-retry]').hidden,true);
  assert.equal(f.all('.leaflet-overlay-pane path').length,3);
});

test('balances work without Leaflet and radar explanation never presents an unvalidated layer as measured water',async t=>{
  const f=await fixture(t,{realMap:false});
  assert.match(f.query('[data-gw-map-status]').textContent,/mapa no pudo iniciarse/);
  assert.match(f.query('[data-gw-availability]').textContent,/-12\.386/);
  const button=f.query('[data-gw-radar]'),explanation=f.query('[data-gw-radar-explanation]');
  assert.equal(explanation.hidden,true);f.click(button);
  assert.equal(explanation.hidden,false);assert.equal(button.getAttribute('aria-expanded'),'true');
  assert.match(explanation.textContent,/línea de visión.*indirecta/);
  assert.match(explanation.textContent,/InSAR local todavía no integrado.*productos OPERA catalogados/);
  assert.match(explanation.textContent,/SAR no detecta directamente agua profunda/);
  assert.match(explanation.textContent,/hundimiento no demuestra por sí solo extracción/);
  assert.match(f.query('.gw-future').textContent,/cobertura del suelo.*registros piezométricos/);
  assert.ok(f.query('.gw-future button').disabled);
  assert.equal(f.all('[data-gw-map] img').length,0);
  f.click(button);assert.equal(explanation.hidden,true);
});

test('failed imagery falls back to a continuous street map, then local boundaries, with a recoverable retry and no lost balance',async t=>{
  const f=await fixture(t);
  const tileLayers=()=>f.layers().filter(layer=>layer instanceof f.window.L.TileLayer);
  const fail=layer=>{for(let i=0;i<4;i++)layer.fire('tileerror',{tile:f.window.document.createElement('img'),error:new Error('Provider unavailable')});};
  const initialSummary=f.query('[data-gw-summary]').textContent;
  const primary=tileLayers().find(layer=>/World_Imagery/.test(layer._url));
  assert.ok(primary,'Esri imagery provides the initial continuous geographic context');
  primary.fire('tileload',{tile:f.window.document.createElement('img')});primary.fire('load');
  assert.doesNotMatch(f.query('[data-gw-map-caption]').textContent,/4 nov 2026/,'do not reuse a local Sentinel-2 acquisition date for the imagery mosaic');
  fail(primary);
  assert.equal(f.map.hasLayer(primary),false,'failed imagery is removed instead of leaving broken tiles');
  const fallback=tileLayers().find(layer=>/openstreetmap/.test(layer._url));
  assert.ok(fallback,'a different provider supplies the geographic fallback');
  assert.ok(!fallback.options.bounds);
  assert.equal(f.query('[data-gw-basemap-status]').dataset.state,'map');
  assert.ok(f.query('[data-gw-map-caption] a').href.startsWith('https://www.openstreetmap.org/'));
  const fallbackStatus=f.query('[data-gw-basemap-status]').textContent;
  primary.fire('tileload',{tile:f.window.document.createElement('img')});primary.fire('load');
  assert.equal(f.query('[data-gw-basemap-status]').textContent,fallbackStatus,'late events cannot restore the failed provider state');
  fail(fallback);
  assert.equal(tileLayers().length,0,'the final fallback uses local official vectors');
  assert.equal(f.all('.leaflet-tile-pane img').length,0);
  assert.equal(f.all('.leaflet-overlay-pane path').length,3);
  assert.equal(f.query('[data-gw-summary]').textContent,initialSummary);
  assert.match(f.query('[data-gw-zone]').textContent,/Área Metropolitana de Monterrey.*1906/);
  assert.equal(f.query('[data-gw-basemap-retry]').hidden,false);
  assert.equal(f.explorer.select('1905'),true,'selection still works when both remote providers fail');
  assert.match(f.query('.gw-state').textContent,/positiva/);
  f.click(f.query('[data-gw-basemap-retry]'));
  const retried=tileLayers().find(layer=>/World_Imagery/.test(layer._url));
  assert.ok(retried && retried!==primary,'retry creates a fresh imagery layer');
  retried.fire('tileload',{tile:f.window.document.createElement('img')});retried.fire('load');
  assert.equal(f.query('[data-gw-select]').value,'1905');
  assert.match(f.query('[data-gw-zone]').textContent,/Acuífero de prueba.*1905/);
  assert.equal(f.all('.leaflet-overlay-pane path').length,3);
});

test('optional locality labels may fail without removing satellite imagery or official selectable zone names',async t=>{
  const f=await fixture(t);
  const tiles=f.layers().filter(layer=>layer instanceof f.window.L.TileLayer);
  const imagery=tiles.find(layer=>/World_Imagery/.test(layer._url));
  const places=tiles.find(layer=>/World_Boundaries_and_Places/.test(layer._url));
  assert.ok(imagery && places);
  places.fire('tileerror',{tile:f.window.document.createElement('img'),error:new Error('Optional labels unavailable')});
  assert.equal(f.map.hasLayer(places),false);
  assert.equal(f.map.hasLayer(imagery),true,'an optional labels failure does not discard the available satellite basemap');
  assert.equal(f.layers().filter(layer=>layer instanceof f.window.L.TileLayer).length,1);
  assert.equal(f.query('[data-gw-basemap-retry]').hidden,false);
  const status=f.query('[data-gw-basemap-status]').textContent;
  assert.match(status,/localidades|nombres/i);
  places.fire('tileload',{tile:f.window.document.createElement('img')});
  places.fire('tileerror',{tile:f.window.document.createElement('img')});
  assert.equal(f.map.hasLayer(imagery),true);
  assert.equal(f.query('[data-gw-basemap-status]').textContent,status,'late optional-layer events cannot change the active map state');
  f.click(f.query('[data-gw-all]'));
  const other=f.query('[data-gw-zone-id="1905"]');
  assert.equal(other.hidden,false);
  f.click(other);
  assert.equal(f.query('[data-gw-select]').value,'1905','official zone labels remain interactive');
  assert.match(f.query('[data-gw-zone]').textContent,/Acuífero de prueba.*1905/);
  assert.equal(other.hidden,false);
  assert.equal(other.getAttribute('aria-pressed'),'true');
  assert.equal(f.all('.leaflet-overlay-pane path').length,3);
});

test('geometry retains its own source and date when the balance index fails',async t=>{
  const f=await fixture(t,{fetcher:async url=>url.endsWith('.geojson')?new Response(JSON.stringify({...geometry,geometrySource:index.geometrySource})):new Response(null,{status:503})});
  assert.equal(f.all('.leaflet-overlay-pane path').length,3);
  assert.equal(f.query('[data-gw-select]').disabled,false);
  assert.match(f.query('[data-gw-availability]').textContent,/No publicado/);
  assert.match(f.query('[data-gw-zone]').textContent,/Área Metropolitana de Monterrey.*1906/,'the official geometry names the zone even when its balance request fails');
  assert.match(f.query('[data-gw-geometry-source]').textContent,/Límites oficiales.*9 nov 2023/);
  assert.equal(f.query('[data-gw-geometry-source] a').href,index.geometrySource.url);
  assert.equal(f.query('[data-gw-retry]').hidden,false);
});

test('published groundwater files render every official polygon and preserve the distinct study and publication dates',async t=>{
  const [publishedIndex,publishedGeometry]=await Promise.all(['index.json','aquifers.geojson'].map(async file=>JSON.parse(await readFile(new URL(`../public/data/groundwater/${file}`,import.meta.url),'utf8'))));
  const f=await fixture(t,{fetcher:async url=>new Response(JSON.stringify(url.endsWith('.geojson')?publishedGeometry:publishedIndex))});
  assert.equal(f.query('[data-gw-select]').value,'1906');
  assert.equal(f.all('.leaflet-overlay-pane path').length,publishedGeometry.features.length);
  assert.ok(publishedGeometry.features.length>1);
  for(const path of f.all('.leaflet-overlay-pane path'))assert.doesNotMatch(path.getAttribute('d'),/NaN|undefined/);
  assert.equal(f.all('path[aria-pressed="true"]').length,1);
  assert.match(f.query('[data-gw-availability]').textContent,/-12\.386.*hm³\/año/);
  assert.match(f.query('.gw-publication').textContent,/9 nov 2023/);
  assert.match(f.query('[data-gw-cutoff]').textContent,/Estudio 2024.*Publicación 9 nov 2023.*Corte REPDA 30 dic 2022/);
  assert.equal(f.query('.leaflet-gw-context-pane img'),null);
  assert.ok(f.layers().some(layer=>layer instanceof f.window.L.TileLayer));
  const labels=f.all('.gw-zone-label');
  assert.equal(labels.length,23,'each official aquifer has a named map label');
  assert.equal(new Set(labels.map(label=>label.dataset.gwZoneId)).size,23);
  for(const feature of publishedGeometry.features){
    const label=f.query(`[data-gw-zone-id="${feature.properties.id}"]`);
    assert.ok(label.textContent.includes(feature.properties.name),`${feature.properties.id}: official name`);
  }
  assert.equal(f.query('[data-gw-zone-id="1906"]').hidden,false);
  f.click(f.query('[data-gw-all]'));
  const officialBounds=f.window.L.geoJSON(publishedGeometry).getBounds();
  assert.ok(f.map.getBounds().contains(officialBounds),'view-all includes the complete 23-aquifer extent');
  assert.equal(f.query('[data-gw-zone-id="1906"]').hidden,false,'collision filtering never hides the selected name');
  assert.equal(f.explorer.select('1901'),true,'a northern aquifer outside the former image crop can be explored');
  assert.match(f.query('[data-gw-zone]').textContent,/Lampazos-Villaldama.*1901/);
  assert.equal(f.query('[data-gw-zone-id="1901"]').hidden,false);
  assert.equal(f.all('.leaflet-overlay-pane path').length,23);
  assert.ok(f.layers().filter(layer=>layer instanceof f.window.L.TileLayer).every(layer=>!layer.options.bounds));
  f.map.setZoom(f.map.getZoom()+1,{animate:false});
  f.click(f.query('[data-gw-all]'));
  assert.equal(f.all('.gw-zone-label').length,23,'zoom and pan do not duplicate zone labels');
  assert.equal(f.query('[data-gw-zone-id="1901"]').hidden,false);
  assert.ok(f.query('.gw-publication a').href.endsWith('DR_1901.pdf'));
  assert.equal(f.query('[data-gw-retry]').hidden,true);
});
