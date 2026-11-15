import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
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
  assert.match(plot.textContent,/Precipitación diaria · mm\/día/);
  chart.destroy();dom.window.close();
});
