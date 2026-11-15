import { timestamp, combinedStorage } from './aqua-data.mjs';
const DAY = 86400000;
export const usableObservation = row => Number.isFinite(row.value) && Number.isFinite(timestamp(row)) && !['failed_quality', 'unavailable'].includes(row.quality);

// Padding is only display space: no values are generated at either endpoint.
export function observedTimeDomain(rows) {
  const times = rows.filter(usableObservation).map(timestamp);
  if (!times.length) return null;
  const observedMin = Math.min(...times), observedMax = Math.max(...times);
  const padding = observedMin === observedMax ? DAY : (observedMax - observedMin) * 0.03;
  return { observedMin, observedMax, min: observedMin - padding, max: observedMax + padding };
}

export function sharedTimeCoverage(series) {
  if (series.length < 2) return { sufficient: true, reason: '' };
  const rows = series.map(value => (value.rows ?? value).filter(usableObservation));
  if (rows.some(value => !value.length)) return { sufficient: false, reason: 'Una de las variables seleccionadas no tiene datos en este período.' };
  const start = Math.max(...rows.map(value => Math.min(...value.map(timestamp))));
  const end = Math.min(...rows.map(value => Math.max(...value.map(timestamp))));
  const sufficient = start < end && rows.every(value => new Set(value.filter(row => timestamp(row) >= start && timestamp(row) <= end).map(timestamp)).size >= 2);
  return { start, end, sufficient, reason: sufficient ? '' : 'Las series no comparten suficiente cobertura temporal para comparar tendencias.' };
}
export const VARIABLES = {
  storage: { name:'Almacenamiento', unit:'hm³', color:'#52d6ed' },
  precipitation: { name:'Precipitación diaria', unit:'mm/día', color:'#66e5ac' },
  rain7: { name:'Lluvia acumulada · 7 días', unit:'mm/7 días', color:'#97e8bf' },
  rain30: { name:'Lluvia acumulada · 30 días', unit:'mm/30 días', color:'#51b98c' },
  rain90: { name:'Lluvia acumulada · 90 días', unit:'mm/90 días', color:'#b5df9c' },
  temperature: { name:'Temperatura media', unit:'°C', color:'#f0be83' },
  relative_humidity: { name:'Humedad relativa media', unit:'%', color:'#b2b9ff' },
  et0: { name:'Evapotranspiración de referencia ET₀', unit:'mm/día', color:'#d4a3d8' },
  built_up_area: { name:'Superficie construida · GHSL', unit:'km²', color:'#d6d797' },
};
export const MAX_SERIES = 4;
export const PRESETS = {
  water: { name:'Agua y lluvia', variables:['storage','precipitation'], date:'2022', scope:'year' },
  climate: { name:'Clima y sequía', variables:['precipitation','temperature','relative_humidity','et0'], date:'2022', scope:'year' },
  urban: { name:'Urbanización y agua', variables:['built_up_area','storage'], scope:'archive' },
};

// Separate reporting precisions; an isolated GHSL epoch never becomes an annual curve.
export function timeSeriesSegments(rows) {
  const groups=new Map(),segments=[];
  for(const row of rows) {
    const precision=row.granularity??(row.date.length===4?'year':row.date.length===7?'month':'day');
    if(!groups.has(precision))groups.set(precision,[]);
    groups.get(precision).push(row);
  }
  for(const [precision,group] of groups) {
    let segment=[];
    for(const row of group.sort((a,b)=>timestamp(a)-timestamp(b))) {
      const usable=usableObservation(row);
      const gap=precision==='month'?45*DAY:precision==='year'?0:1.5*DAY;
      if(!usable||(segment.length&&timestamp(row)-timestamp(segment.at(-1))>gap)) {
        if(segment.length)segments.push(segment);
        segment=[];
      }
      if(usable)segment.push(row);
    }
    if(segment.length)segments.push(segment);
  }
  return segments;
}
export function rollingRain(rows, days) {
  const sorted = rows.filter(row => row.variable === 'precipitation').sort((a,b) => timestamp(a)-timestamp(b));
  const byDay = new Map(sorted.map(row => [row.date, row]));
  return sorted.map(row => {
    const window = Array.from({length:days}, (_,i) => byDay.get(new Date(timestamp(row)-i*DAY).toISOString().slice(0,10)));
    const complete = window.every(item => item && Number.isFinite(item.value));
    return {...row, variable:`rain${days}`, value:complete ? window.reduce((sum,item)=>sum+item.value,0) : null,
      unit:`mm/${days}days`, sourceIds:[...new Set(window.filter(Boolean).map(item=>item.sourceId))], flags:[...(row.flags??[]), complete?'complete_rolling_window':'incomplete_rolling_window']};
  });
}
export function variableRows({storage, weather, urban}, areaId, variable) {
  if (variable === 'storage') return areaId === 'combined' ? combinedStorage(storage.observations) : storage.observations.filter(row=>row.areaId===areaId && row.variable==='storage');
  if (variable === 'built_up_area') return urban.observations.filter(row=>row.variable===variable && row.areaId==='monterrey');
  if (areaId === 'combined') return [];
  const rows = weather.observations.filter(row=>row.areaId===areaId);
  return variable.startsWith('rain') ? rollingRain(rows,Number(variable.slice(4))) : rows.filter(row=>row.variable===variable);
}
export function normalizeRows(rows) {
  const values = rows.map(row=>row.value).filter(Number.isFinite);
  const min=values.length?Math.min(...values):null, max=values.length?Math.max(...values):null;
  return {min,max,constant:min===max,rows:rows.map(row=>({...row, originalValue:row.value, value:Number.isFinite(row.value)?(max===min?50:100*(row.value-min)/(max-min)):null}))};
}
export function completeMonthly(rows) {
  const groups = new Map();
  for (const row of rows) { const key=row.date.slice(0,7); if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row); }
  return [...groups].map(([date,group])=>{
    const expected=new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),0)).getUTCDate();
    const complete=group.length===expected && new Set(group.map(row=>row.date)).size===expected && group.every(row=>Number.isFinite(row.value));
    const sum=complete?group.reduce((value,row)=>value+row.value,0):null;
    const accumulated=['precipitation','et0'].includes(group[0].variable);
    return {...group[0],date,granularity:'month',value:sum===null?null:accumulated?sum:sum/expected,
      unit:accumulated?'mm/month':group[0].unit,aggregation:accumulated?'calendar_month_sum':'calendar_month_mean',
      sourceIds:[...new Set(group.map(row=>row.sourceId))],flags:['calendar_month_aggregate',complete?'complete_month':'incomplete_month']};
  });
}
function correlationMetadata(rows) {
  const row=rows[0],variable=row?.variable,definition=VARIABLES[variable];
  const aggregation=row?.aggregation??'original';
  const monthlyNames={precipitation:'Precipitación acumulada mensual',et0:'ET₀ acumulada mensual',temperature:'Temperatura media mensual',relative_humidity:'Humedad relativa media mensual'};
  return {variable,name:aggregation==='original'?definition?.name??variable:monthlyNames[variable]??definition?.name??variable,
    unit:aggregation==='calendar_month_sum'?'mm/mes':definition?.unit??row?.unit??'',aggregation,
    temporalResolution:row?.granularity??(row?.date.length===7?'month':row?.date.length===4?'year':'day')};
}
export function correlationPairs(first,second) {
  // Monthly storage has no exact day: never join it to an invented daily value.
  const hasMonthlyStorage=[...first,...second].some(row=>row.variable==='storage' && row.date.length===7);
  const prepare=rows=> hasMonthlyStorage ? rows[0]?.variable==='storage' ? rows.filter(row=>row.date.length===7)
    : rows[0]?.date.length>=10 && !rows[0]?.variable.startsWith('rain') ? completeMonthly(rows) : rows : rows;
  const a=prepare(first),b=prepare(second), byDate=new Map(b.filter(row=>Number.isFinite(row.value)).map(row=>[row.date,row]));
  const pairs=a.filter(row=>Number.isFinite(row.value)&&byDate.has(row.date)).map(row=>({date:row.date,x:row.value,y:byDate.get(row.date).value}));
  const metadata={xMetadata:correlationMetadata(a),yMetadata:correlationMetadata(b)};
  if(pairs.length<6)return {pairs,...metadata,r:null,reason:'Se requieren al menos 6 pares con fechas y precisión compatibles; no se rellenan huecos.'};
  const meanX=pairs.reduce((s,p)=>s+p.x,0)/pairs.length,meanY=pairs.reduce((s,p)=>s+p.y,0)/pairs.length;
  const covariance=pairs.reduce((s,p)=>s+(p.x-meanX)*(p.y-meanY),0);
  const denominator=Math.sqrt(pairs.reduce((s,p)=>s+(p.x-meanX)**2,0)*pairs.reduce((s,p)=>s+(p.y-meanY)**2,0));
  return {pairs,...metadata,r:denominator?covariance/denominator:null,reason:denominator?'Pearson descriptivo; autocorrelación, estacionalidad y factores no medidos pueden influir.':'Una serie constante no permite calcular correlación.'};
}
