import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { observationCatalog, availableSelection, coverageState, radarAt, radarLayerAt, radarAbsenceMessage } from '../public/aqua-temporal.mjs';
const read=async path=>JSON.parse(await readFile(new URL(`../public/data/${path}`,import.meta.url),'utf8'));
const [sar,nisar,urban,storage]=await Promise.all([read('sar/index.json'),read('sar/nisar-browse.json'),read('urban/index.json'),read('hydrology/storage.json')]);
const data={sar,nisar,urban,storage,areaId:'la-boca'};
test('map catalogs expose only real dates for the selected layer and reservoir',()=>{
  const radar=observationCatalog({...data,mode:'radar'});
  assert.deepEqual(radar.years,['2015','2018','2020','2022','2024','2025','2026']);
  assert.equal(radar.dates.length,10);
  assert.ok(radar.rows.every(row=>row.areaId==='la-boca'&&row.assets.radarImage));
  assert.equal(radar.dates.some(date=>date==='1995'||date==='2023'),false);
  assert.deepEqual(observationCatalog({...data,mode:'urban'}).dates,['1975','1980','1985','1990','1995','2020']);
  const browse=observationCatalog({...data,mode:'nisar'});
  assert.deepEqual(browse.dates,[nisar.layers.find(row=>row.areaId==='la-boca').date]);
  assert.notEqual(observationCatalog({...data,areaId:'cerro-prieto',mode:'nisar'}).dates[0],browse.dates[0]);
  const official=observationCatalog({...data,mode:'storage'});
  assert.ok(official.dates.includes('2022-09'),'official monthly estimates keep their published precision');
  assert.ok(official.rows.every(row=>row.areaId==='la-boca'&&Number.isFinite(row.value)));
});
test('unprocessed radar and missing urban rasters never enter the map calendar',()=>{
  assert.deepEqual(observationCatalog({...data,areaId:'unknown',mode:'radar'}).dates,[]);
  const withoutAsset=structuredClone(sar); delete withoutAsset.observations.find(row=>row.areaId==='la-boca').assets.radarImage;
  assert.equal(observationCatalog({...data,sar:withoutAsset,mode:'radar'}).dates.length,9);
  assert.equal(observationCatalog({...data,urban:{...urban,layers:urban.layers.filter(row=>row.date!=='1995')},mode:'urban'}).years.includes('1995'),false);
  assert.equal(availableSelection(['1975','1980','2020'],'1995'),'2020');
  assert.equal(availableSelection([], '2022'),'');
  assert.equal(availableSelection(['2022-01-09','2022-11-17','2026-11-03'],'2022'),'2022-11-17');
});
test('calendar selection prefers the exact instant, then a real acquisition on the same UTC day',()=>{
  const dates=['2026-07-18T00:41:21Z','2026-07-18T01:00:00Z','2026-11-03T00:41:23Z'];
  assert.equal(availableSelection(dates, dates[1]), dates[1]);
  assert.equal(availableSelection(dates, '2026-07-18T00:41:46Z'), dates[0]);
  assert.equal(availableSelection(dates, '2026-07-18'), dates[0]);
});
test('maps never retain radar on another date, month or year; published quality stays explicit',()=>{
  const rows=[{areaId:'la-boca',variable:'surface_water_area',date:'2022-01-09T12:00:00Z',value:2,quality:'processed_unvalidated'}, {areaId:'la-boca',variable:'surface_water_area',date:'2022-07-20T12:00:00Z',value:null,quality:'failed_quality'}];
  for(const date of ['1995','2022','2022-01','2022-01-10','2022-07-20T11:00:00Z']) assert.equal(radarAt(rows,'la-boca',date),null);
  assert.equal(radarAt(rows,'la-boca','2022-01-09'),rows[0]);
  assert.equal(radarAt(rows,'la-boca',rows[1].date),rows[1]);
  assert.equal(radarLayerAt(rows,'la-boca','2022-01-10'),null);
  assert.equal(radarLayerAt(rows,'la-boca',rows[0].date),rows[0]);
  assert.equal(coverageState(rows[1],rows[1].date).status,'rejected');
  assert.equal(radarAbsenceMessage(rows,'la-boca','1995'),'No tenemos una observación radar para este año.');
  assert.equal(radarAbsenceMessage(rows,'la-boca','2022-06-01'),'No tenemos una observación radar para esta fecha.');
});
