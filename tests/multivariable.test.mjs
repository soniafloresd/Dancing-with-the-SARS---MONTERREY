import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFile } from 'node:fs/promises';
import * as chartData from '../public/aqua-multivariable-data.mjs';
import {rollingRain,completeMonthly,normalizeRows,correlationPairs,variableRows} from '../public/aqua-multivariable-data.mjs';
import {createMultivariableChart} from '../public/aqua-multivariable.mjs';
const rows=Array.from({length:31},(_,i)=>({date:`2024-01-${String(i+1).padStart(2,'0')}`,variable:'precipitation',value:1,sourceId:'official',quality:'estimated'}));
test('rainfall windows and monthly totals require every calendar day, never fill gaps',()=>{
  assert.equal(rollingRain(rows,7)[5].value,null);assert.equal(rollingRain(rows,7)[6].value,7);
  const gap=rows.filter((_,i)=>i!==3);assert.equal(rollingRain(gap,7)[5].value,null);
  assert.equal(completeMonthly(rows)[0].value,31);assert.equal(completeMonthly(gap)[0].value,null);
});
test('normalization preserves nulls and explicitly centers constant series',()=>{
  const n=normalizeRows([{value:10},{value:null},{value:30}]);assert.deepEqual(n.rows.map(r=>r.value),[0,null,100]);
  assert.equal(normalizeRows([{value:5},{value:5}]).rows[0].value,50);
});
test('correlation uses actual compatible pairs and does not manufacture monthly/daily matches',()=>{
  assert.equal(correlationPairs(rows,rows.map(r=>({...r,value:Number(r.date.slice(-2))}))).r,null);
  const changing=rows.map((r,i)=>({...r,value:i}));assert.ok(Math.abs(correlationPairs(changing,changing.map(r=>({...r,value:r.value*2}))).r-1)<1e-12);
  const storage=[{variable:'storage',date:'2024-01',value:100}];assert.equal(correlationPairs(storage,rows).pairs.length,1);assert.equal(correlationPairs(storage,rows.slice(1)).pairs.length,0);
  assert.equal(correlationPairs(storage,rows).r,null);
});
test('combined reservoir selection never invents a combined basin meteorology',()=>{
  assert.deepEqual(variableRows({storage:{observations:[]},weather:{observations:rows},urban:{observations:[]}},'combined','precipitation'),[]);
});

test('monthly correlation carries summed precipitation/ET0 units and mean temperature/humidity units',()=>{
  const storage=[{variable:'storage',date:'2024-01',value:100,unit:'hm3'}];
  for(const variable of ['precipitation','et0']) {
    const daily=rows.map(row=>({...row,variable,unit:'mm/day'}));
    const monthly=completeMonthly(daily)[0];
    assert.equal(monthly.value,31);
    assert.equal(monthly.unit,'mm/month');
    assert.equal(monthly.aggregation,'calendar_month_sum');
    const result=correlationPairs(storage,daily);
    assert.equal(result.yMetadata.unit,'mm/mes');
    assert.equal(result.yMetadata.aggregation,'calendar_month_sum');
    assert.equal(result.xMetadata.unit,'hm³');
    assert.equal(correlationPairs(daily,storage).xMetadata.unit,'mm/mes');
  }
  for(const [variable,unit,display] of [['temperature','degC','°C'],['relative_humidity','%','%']]) {
    const daily=rows.map(row=>({...row,variable,unit,value:25}));
    assert.equal(completeMonthly(daily)[0].value,25);
    const result=correlationPairs(storage,daily);
    assert.equal(result.yMetadata.unit,display);
    assert.equal(result.yMetadata.aggregation,'calendar_month_mean');
  }
  assert.equal(correlationPairs(rows,rows).xMetadata.unit,'mm/día');
});

test('scatter axes and tooltips use monthly totals while raw daily view retains daily units',()=>{
  const dom=new JSDOM('<main></main>');
  const container=dom.window.document.querySelector('main');
  const storage={sources:[],observations:[{variable:'storage',date:'2024-01',value:100,areaId:'la-boca'}]};
  const weather={sources:[],observations:rows.map(row=>({...row,areaId:'la-boca'}))};
  const chart=createMultivariableChart(container,{storage,weather,urban:{sources:[],observations:[]},reservoirs:[{id:'la-boca',name:'La Boca'}]});
  chart.setDate('2024');
  const control=container.querySelector('[data-multi="mode"]');
  control.value='correlation';control.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  const plot=container.querySelector('.multi-plot');
  assert.match(plot.textContent,/Precipitación acumulada mensual · mm\/mes/);
  assert.doesNotMatch(plot.textContent,/mm\/día/);
  assert.match(plot.querySelector('circle title').textContent,/31.*mm\/mes/);
  control.value='raw';control.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  const units=container.querySelector('[data-multi="unit"]');
  if(units){units.value='mm/día';units.dispatchEvent(new dom.window.Event('change',{bubbles:true}));}
  assert.match(plot.textContent,/Precipitación diaria · mm\/día/);
  chart.destroy();dom.window.close();
});

const json=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
const realData={storage:await json('../public/data/hydrology/storage.json'),weather:await json('../public/data/hydrology/weather.json'),urban:await json('../public/data/urban/index.json')};
function realChart(){
  const dom=new JSDOM('<main></main>'),container=dom.window.document.querySelector('main'),dates=[];
  const chart=createMultivariableChart(container,{...realData,reservoirs:[{id:'la-boca',name:'La Boca'},{id:'cerro-prieto',name:'Cerro Prieto'}],onSelectDate:date=>dates.push(date)});
  const change=(selector,value)=>{const control=container.querySelector(selector);control.value=value;control.dispatchEvent(new dom.window.Event('change',{bubbles:true}));};
  const checkbox=(key,checked)=>{const control=container.querySelector(`input[value="${key}"]`);control.checked=checked;control.dispatchEvent(new dom.window.Event('change',{bubbles:true}));};
  return {dom,container,chart,dates,change,checkbox,close(){chart.destroy();dom.window.close();}};
}
test('one useful default chart retains original values and legend visibility without a second plot',()=>{
  const f=realChart();try{
    assert.deepEqual(f.chart.getState().selected,['storage','precipitation']);
    assert.equal(f.chart.getState().date,'2022');
    assert.equal(f.container.querySelectorAll('.multi-plot svg').length,1);
    assert.deepEqual([...f.container.querySelectorAll('[data-series]')].map(el=>el.dataset.series),['storage','precipitation']);
    const point=f.container.querySelector('[data-series="storage"] [data-multi-point]');
    assert.match(point.querySelector('title').textContent,/hm³.*índice/);
    point.dispatchEvent(new f.dom.window.FocusEvent('focusin',{bubbles:true}));
    assert.match(f.container.querySelector('.multi-inspector').textContent,/hm³/);
    point.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.equal(f.dates.at(-1),point.dataset.multiPoint);
    f.container.querySelector('[data-multi-legend="precipitation"]').click();
    assert.equal(f.container.querySelector('[data-series="precipitation"]'),null);
    assert.deepEqual(f.chart.getState().selected,['storage','precipitation']);
    assert.equal(f.container.querySelectorAll('.multi-plot svg').length,1);
  }finally{f.close();}
});
test('presets and period controls coordinate real dates and enforce four selected series',()=>{
  const f=realChart();try{
    f.container.querySelector('[data-multi-preset="climate"]').click();
    assert.equal(f.chart.getState().selected.length,4);
    assert.equal(f.dates.at(-1),'2022');
    f.checkbox('storage',true);
    assert.equal(f.chart.getState().selected.length,4);
    assert.match(f.container.querySelector('.multi-selection-status').textContent,/4/);
    assert.equal(f.chart.getState().selected.includes('storage'),false);
    f.change('[data-multi="period"]','2024');
    assert.equal(f.dates.at(-1),'2024-06-25');
    assert.equal(f.chart.getState().date,'2024-06-25');
    f.container.querySelector('[data-multi-preset="urban"]').click();
    assert.deepEqual(f.chart.getState().selected,['built_up_area','storage']);
    assert.equal(f.chart.getState().scope,'archive');
    assert.equal(f.dates.at(-1),'2020');
    assert.equal(f.container.querySelectorAll('.multi-plot svg').length,1);
  }finally{f.close();}
});
test('raw view has one explicit unit axis and only compatible visible series',()=>{
  const f=realChart();try{
    f.checkbox('et0',true);
    f.change('[data-multi="mode"]','raw');
    f.change('[data-multi="unit"]','mm/día');
    assert.equal(f.container.querySelectorAll('.multi-plot svg').length,1);
    assert.deepEqual([...f.container.querySelectorAll('[data-series]')].map(el=>el.dataset.series),['precipitation','et0']);
    assert.match(f.container.querySelector('.multi-unit-note').textContent,/Almacenamiento.*hm³/);
    assert.match(f.container.querySelector('.multi-plot').textContent,/mm\/día/);
    assert.equal(f.container.querySelector('.multi-small'),null);
  }finally{f.close();}
});
test('unavailable variables stay in the selector and never produce empty subplots',()=>{
  const f=realChart();try{
    f.chart.setDate('2026');
    const status=f.container.querySelector('[data-multi-availability="precipitation"]');
    assert.match(status.textContent,/Sin datos/);
    assert.equal(f.container.querySelectorAll('.multi-plot svg').length,1);
    assert.equal(f.container.querySelector('[data-series="precipitation"]'),null);
    assert.equal(f.container.querySelector('[data-series="storage"]')!==null,true);
    f.chart.setDate('1976');
    assert.equal(f.container.querySelectorAll('.multi-plot svg').length,0);
    assert.equal(f.container.querySelectorAll('.multi-plot .empty-message').length,1);
  }finally{f.close();}
});
test('time-series paths never bridge missing observations, long gaps, or GHSL epochs',()=>{
  const points=[{date:'2022-06-01',value:1},{date:'2022-06-02',value:2},{date:'2022-06-03',value:null},{date:'2022-06-04',value:3},{date:'2022-07-04',value:4}];
  assert.deepEqual(chartData.timeSeriesSegments(points).map(segment=>segment.length),[2,1,1]);
  assert.deepEqual(chartData.timeSeriesSegments([{date:'1975',value:1},{date:'1980',value:2}]).map(segment=>segment.length),[1,1]);
  assert.deepEqual(chartData.timeSeriesSegments([{date:'2022-01',value:1},{date:'2022-02',value:2},{date:'2022-06',value:3}]).map(segment=>segment.length),[2,1]);
});
test('advanced correlation replaces the main plot and global date updates preserve the chosen archive without echo',()=>{
  const f=realChart();try{
    f.change('[data-multi="period"]','archive');
    f.change('[data-multi="mode"]','correlation');
    assert.equal(f.container.querySelectorAll('.multi-plot svg').length,1);
    assert.equal(f.container.querySelectorAll('.multi-plot circle').length,5);
    assert.match(f.container.querySelector('.multi-explanation').textContent,/5 pares.*correlación no calculable/);
    assert.match(f.container.querySelector('.multi-plot').textContent,/mm\/mes/);
    const before=f.dates.length;
    f.chart.setDate('2024-06-25');
    assert.equal(f.chart.getState().scope,'archive');
    assert.equal(f.dates.length,before);
    f.chart.setPreset('water',false);
    assert.equal(f.chart.getState().mode,'normalized');
    assert.equal(f.chart.getState().date,'2022');
    assert.equal(f.dates.length,before);
  }finally{f.close();}
});

test('observed domain ignores missing, rejected and invalid records and adds only a small visual margin',()=>{
  const observations=[{date:'2024-06-01',value:0},{date:'2024-07-01',value:3},{date:'2024-12-31',value:null},{date:'2024-01-01',value:90,quality:'failed_quality'},{date:'invalid',value:10}];
  const domain=chartData.observedTimeDomain(observations);
  assert.equal(domain.observedMin,Date.parse('2024-06-01'));
  assert.equal(domain.observedMax,Date.parse('2024-07-01'));
  assert.equal(domain.min,domain.observedMin-(domain.observedMax-domain.observedMin)*.03);
  assert.equal(chartData.observedTimeDomain([{date:'2024',value:null}]),null);
  assert.equal(observations[2].value,null,'display fitting must not fill absent values');
});

test('shared coverage warns for missing series, disjoint periods and an isolated shared point',()=>{
  const series=[{date:'2024-06-01',value:1},{date:'2024-06-02',value:2}];
  assert.equal(chartData.sharedTimeCoverage([series,[]]).sufficient,false);
  assert.equal(chartData.sharedTimeCoverage([series,[{date:'2023',value:1}]]).sufficient,false);
  assert.equal(chartData.sharedTimeCoverage([series,[series[0]]]).sufficient,false);
  assert.equal(chartData.sharedTimeCoverage([series,series]).sufficient,true);
});

test('an incomplete year fits its actual data and manual dates remain bounded by real observations',()=>{
  const dom=new JSDOM('<main></main>'),container=dom.window.document.querySelector('main');
  const storage={sources:[],observations:[{date:'2024-06-01',value:100},{date:'2024-07-01',value:120}].map(row=>({...row,variable:'storage',areaId:'la-boca'}))};
  const weather={sources:[],observations:[{date:'2024-06-05',value:3},{date:'2024-06-06',value:0}].map(row=>({...row,variable:'precipitation',areaId:'la-boca'}))};
  const chart=createMultivariableChart(container,{storage,weather,urban:{sources:[],observations:[]},reservoirs:[{id:'la-boca',name:'La Boca'}],selectedDate:'2024'});
  try {
    let plot=container.querySelector('.multi-plot svg');
    assert.equal(Number(plot.dataset.observedMin),Date.parse('2024-06-01'));
    assert.equal(Number(plot.dataset.observedMax),Date.parse('2024-07-01'));
    assert.ok(Number(plot.dataset.max)-Number(plot.dataset.min)<33*86400000,'does not leave a whole empty calendar year');
    assert.equal(container.querySelector('.multi-coverage-note').hidden,false);
    container.querySelector('[data-multi="start"]').value='2024-06-04';
    container.querySelector('[data-multi="end"]').value='2024-06-07';
    container.querySelector('[data-multi-apply]').click();
    assert.equal(chart.getState().scope,'custom');
    plot=container.querySelector('.multi-plot svg');
    assert.equal(Number(plot.dataset.observedMin),Date.parse('2024-06-05'));
    assert.equal(Number(plot.dataset.observedMax),Date.parse('2024-06-06'));
    assert.equal(container.querySelectorAll('.multi-plot [data-multi-point]').length,2);
    assert.equal(container.querySelector('[data-series="storage"]'),null);
    container.querySelector('[data-multi="start"]').value='2025-01-01';
    container.querySelector('[data-multi-apply]').click();
    assert.match(container.querySelector('.multi-selection-status').textContent,/fecha inicial/);
    assert.equal(chart.getState().customStart,'2024-06-04','invalid range must not change the displayed data');
    chart.setPreset('water',false);
    assert.equal(chart.getState().scope,'year');
  } finally { chart.destroy();dom.window.close(); }
});

test('combined storage fits complete real dates and never turns an absent reservoir into zero',()=>{
  const dom=new JSDOM('<main></main>'),container=dom.window.document.querySelector('main');
  const reservoirs=[{id:'la-boca',name:'La Boca'},{id:'cerro-prieto',name:'Cerro Prieto'},{id:'el-cuchillo',name:'El Cuchillo'}];
  const makeRows=(date,values)=>values.map((value,i)=>({date,value,variable:'storage',unit:'hm3',granularity:'day',areaId:reservoirs[i].id,quality:'observed'}));
  const storage={sources:[],observations:[...makeRows('2024-01-01',[1,2]),...makeRows('2024-06-01',[10,20,30]),...makeRows('2024-06-03',[12,23,35]),...makeRows('2024-12-31',[10,null,20])]};
  const datasets={storage,weather:{sources:[],observations:[]},urban:{sources:[],observations:[]}};
  const combined=variableRows(datasets,'combined','storage');
  assert.deepEqual(combined.map(row=>row.value),[null,60,70,null]);
  const chart=createMultivariableChart(container,{...datasets,reservoirs,selectedDate:'2024'});
  try {
    const area=container.querySelector('[data-multi="area"]');area.value='combined';area.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
    const plot=container.querySelector('.multi-plot svg');
    assert.equal(Number(plot.dataset.observedMin),Date.parse('2024-06-01'));
    assert.equal(Number(plot.dataset.observedMax),Date.parse('2024-06-03'));
    assert.equal(container.querySelectorAll('[data-series="storage"] [data-multi-point]').length,2);
    assert.equal(container.querySelector('.multi-coverage-note').hidden,false);
    assert.match(container.querySelector('.multi-coverage-note').textContent,/no tiene datos/);
  } finally { chart.destroy();dom.window.close(); }
});

test('urban epochs and recent water remain visibly separate when their coverage does not overlap',()=>{
  const dom=new JSDOM('<main></main>'),container=dom.window.document.querySelector('main');
  const storage={sources:[],observations:[{date:'2022-06-01',value:10},{date:'2022-07-01',value:20}].map(row=>({...row,variable:'storage',areaId:'la-boca'}))};
  const urban={sources:[],observations:[{date:'1975',value:40},{date:'2020',value:300}].map(row=>({...row,variable:'built_up_area',areaId:'monterrey'}))};
  const chart=createMultivariableChart(container,{storage,weather:{sources:[],observations:[]},urban,reservoirs:[{id:'la-boca',name:'La Boca'}]});
  try {
    chart.setPreset('urban',false);
    const plot=container.querySelector('.multi-plot svg');
    assert.equal(Number(plot.dataset.observedMin),Date.parse('1975-12-31'));
    assert.equal(Number(plot.dataset.observedMax),Date.parse('2022-07-01'));
    assert.equal(container.querySelectorAll('[data-series="built_up_area"] .multi-line').length,0);
    assert.equal(container.querySelector('.multi-coverage-note').hidden,false);
    assert.match(container.querySelector('.multi-coverage-note').textContent,/no comparten suficiente cobertura/);
    assert.equal(container.querySelectorAll('.multi-plot [data-multi-point]').length,4);
  } finally { chart.destroy();dom.window.close(); }
});
