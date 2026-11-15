import { labelDate,number,timestamp,escapeHtml as e,safeUrl } from './aqua-data.mjs';
import { VARIABLES,variableRows,normalizeRows,correlationPairs } from './aqua-multivariable-data.mjs';

export function createMultivariableChart(container,{storage,weather,urban,reservoirs,onSelectDate=()=>{}}) {
  let date=new Date().toISOString().slice(0,4),area='la-boca',mode='normalized',scope='year';
  const selected=new Set(['storage','precipitation']);
  const datasets={storage,weather,urban};
  const sources=new Map([...storage.sources,...weather.sources,...urban.sources].map(source=>[source.id,source]));
  container.innerHTML=`<section class="multi-module"><div class="aq-chart-heading"><div><p class="aq-chart-eyebrow">EXPLICACIÓN MULTIVARIABLE</p><h3>Explora relaciones. Conserva las diferencias.</h3></div></div><p class="multi-intro">Compara evidencia sin convertir correlación en causa. Los datos meteorológicos son reanálisis ERA5 de una celda; ET₀ no mide evaporación del embalse.</p><div class="multi-controls"><label>Presa o conjunto<select data-multi="area">${reservoirs.map(r=>`<option value="${e(r.id)}">${e(r.name)}</option>`).join('')}<option value="combined">Las tres presas · almacenamiento</option></select></label><label>Visualización<select data-multi="mode"><option value="normalized">Índice 0–100</option><option value="raw">Valores y unidades originales</option><option value="correlation">Explorar correlación</option></select></label><label>Intervalo de contexto<select data-multi="scope"><option value="year">Año de la fecha global</option><option value="archive">Todo el archivo disponible</option></select></label></div><fieldset class="multi-variables"><legend>Variables disponibles</legend>${Object.entries(VARIABLES).map(([key,v])=>`<label><input type="checkbox" value="${key}" ${selected.has(key)?'checked':''}><span style="--series-color:${v.color}">${e(v.name)}</span></label>`).join('')}</fieldset><p class="multi-unavailable">Sequía oficial, humedad del suelo e industria: sin serie verificada incorporada. Urbanización e industria son variables diferentes.</p><div class="multi-context" role="status"></div><div class="multi-plot"></div><div class="multi-explanation"></div><details class="multi-provenance"><summary>Fuentes y cobertura de las variables</summary><div></div></details><div class="multi-shortcuts"><span>Explorar periodos con meteorología:</span><button type="button" data-multi-date="2022-07-20">Ver 2022</button><button type="button" data-multi-date="2024-06-25">Ver Alberto 2024</button></div></section>`;
  const root=container.firstElementChild;root.querySelector('[data-multi="area"]').value=area;
  const rowsFor=variable=>variableRows(datasets,area,variable).filter(row=>scope==='archive'||row.date.startsWith(date.slice(0,4))).sort((a,b)=>timestamp(a)-timestamp(b));
  const name=()=>reservoirs.find(r=>r.id===area)?.name??'Las tres presas';
  function line(rows,color,minTime,maxTime,yMin,yMax,normalized=false){
    const x=t=>52+(t-minTime)/(maxTime-minTime||1)*690,y=v=>180-(v-yMin)/(yMax-yMin||1)*145;
    const paths=[],points=[];let previous=null;
    rows.forEach(row=>{
      if(!Number.isFinite(row.value)){previous=null;return;}
      const t=timestamp(row),gap=row.date.length===4?6*366:row.date.length===7?45:1.5;
      // Annual GHSL epochs are separate points, never a fabricated annual curve.
      if(previous&&row.date.length!==4&&previous.date.length===row.date.length&&t-timestamp(previous)<=gap*86400000)paths.push(`<path d="M${x(timestamp(previous))},${y(previous.value)} L${x(t)},${y(row.value)}" stroke="${color}" fill="none" stroke-width="2"/>`);
      points.push(`<circle cx="${x(t)}" cy="${y(row.value)}" r="3" fill="${color}" tabindex="0" role="button" data-multi-point="${e(row.date)}" aria-label="${e(labelDate(row.date))}, ${number(normalized?row.originalValue:row.value,2)}"><title>${e(labelDate(row.date))} · ${number(normalized?row.originalValue:row.value,2)}${normalized?' · índice '+number(row.value):''}</title></circle>`);previous=row;
    });return paths.join('')+points.join('');
  }
  function render(){
    const series=[...selected].map(key=>({key,...VARIABLES[key],rows:rowsFor(key)}));
    root.querySelector('.multi-context').textContent=`Fecha global: ${labelDate(date)} · ${name()} · ${scope==='year'?'ventana '+date.slice(0,4):'archivo completo como contexto; la fecha global no cambia'}`;
    const plot=root.querySelector('.multi-plot'),explanation=root.querySelector('.multi-explanation');
    if(!series.length){plot.innerHTML='<p class="empty-message">Selecciona al menos una variable.</p>';explanation.textContent='';return;}
    if(mode==='correlation'){
      const [a,b]=series;
      if(series.length!==2){plot.innerHTML='<p class="empty-message">Activa exactamente dos variables para comparar sus pares de fechas.</p>';explanation.textContent='No se interpolan observaciones para crear pares.';}
      else{const result=correlationPairs(a.rows,b.rows),pairs=result.pairs,xMetadata=result.xMetadata,yMetadata=result.yMetadata;
        const xs=pairs.map(p=>p.x),ys=pairs.map(p=>p.y),xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
        plot.innerHTML=pairs.length?`<svg viewBox="0 0 800 260" role="img" aria-label="Dispersión de pares compatibles"><path d="M60 20V210H750" fill="none" stroke="#496273"/>${pairs.map(p=>`<circle cx="${60+(p.x-xmin)/(xmax-xmin||1)*690}" cy="${210-(p.y-ymin)/(ymax-ymin||1)*185}" r="4" fill="#66e5ac"><title>${e(labelDate(p.date))}: ${number(p.x,2)} ${e(xMetadata.unit)} / ${number(p.y,2)} ${e(yMetadata.unit)}</title></circle>`).join('')}<text x="60" y="238">${e(xMetadata.name)} · ${e(xMetadata.unit)} · ${number(xmin)} a ${number(xmax)}</text><text x="60" y="14">${e(yMetadata.name)} · ${e(yMetadata.unit)} · ${number(ymin)} a ${number(ymax)}</text></svg>`:'<p class="empty-message">Sin pares compatibles en este intervalo. Prueba temperatura y humedad, o cambia el año.</p>';
        explanation.textContent=`${pairs.length} pares · ${result.r===null?'correlación no calculable':'r = '+number(result.r,3)}. ${result.reason} Correlación no implica causalidad. Para comparar almacenamiento mensual con meteorología se usan únicamente meses meteorológicos completos; el día del volumen sigue siendo desconocido. Los acumulados mensuales de lluvia/ET₀ se expresan en mm/mes en esa comparación.`;
      }
    }else{
      const dates=series.flatMap(s=>s.rows.filter(row=>Number.isFinite(row.value)).map(timestamp));
      const start=scope==='year'?Date.UTC(Number(date.slice(0,4)),0,1):Math.min(...dates),end=scope==='year'?Date.UTC(Number(date.slice(0,4)),11,31):Math.max(...dates);
      if(!dates.length)plot.innerHTML='<p class="empty-message">Sin datos de las variables elegidas en este periodo. Los huecos no equivalen a cero.</p>';
      else if(mode==='normalized'){
        plot.innerHTML=`<svg viewBox="0 0 800 225" role="group" aria-label="Variables normalizadas de cero a cien"><path d="M52 30V180H742" fill="none" stroke="#496273"/><text x="12" y="40">100</text><text x="25" y="183">0</text>${series.map(s=>line(normalizeRows(s.rows).rows,s.color,start,end,0,100,true)).join('')}<text x="52" y="212">${e(labelDate(new Date(start).toISOString().slice(0,10)))}</text><text x="742" y="212" text-anchor="end">${e(labelDate(new Date(end).toISOString().slice(0,10)))}</text></svg>`;
      }else plot.innerHTML=series.map(s=>{const values=s.rows.map(r=>r.value).filter(Number.isFinite),min=Math.min(0,...values),max=Math.max(1,...values);return `<div class="multi-small"><h4 style="color:${s.color}">${e(s.name)} · ${e(s.unit)}</h4>${values.length?`<svg viewBox="0 0 800 220" role="group" aria-label="${e(s.name)} en ${e(s.unit)}"><path d="M52 30V180H742" fill="none" stroke="#496273"/><text x="5" y="40">${number(max)}</text><text x="5" y="180">${number(min)}</text>${line(s.rows,s.color,start,end,min,max)}<text x="52" y="210">${e(labelDate(new Date(start).toISOString().slice(0,10)))}</text><text x="742" y="210" text-anchor="end">${e(labelDate(new Date(end).toISOString().slice(0,10)))}</text></svg>`:'<p>Sin observaciones en este intervalo.</p>'}</div>`;}).join('');
      explanation.textContent=mode==='normalized'?'Índice = 100 × (valor − mínimo) / (máximo − mínimo) dentro del intervalo mostrado, por variable. No compara magnitudes ni unidades. Una serie constante se sitúa en 50. Los huecos permanecen vacíos.':'Cada variable tiene su propio eje y unidades; el eje temporal es común. Las líneas unen registros contiguos compatibles, no nuevas mediciones. GHSL conserva puntos por época.';
    }
    root.querySelector('.multi-provenance div').innerHTML=series.map(s=>{const values=s.rows.filter(row=>Number.isFinite(row.value)),ids=[...new Set(s.rows.flatMap(row=>row.sourceIds??[row.sourceId]))];return `<p><b style="color:${s.color}">${e(s.name)} · ${e(s.unit)}</b>: ${values.length} valores${values.length?' · '+e(labelDate(values[0].date))+' → '+e(labelDate(values.at(-1).date)):''}. ${s.key==='built_up_area'?'Estimación GHSL; rectángulo fijo, no industria.':s.key==='storage'?'Registros oficiales; precisión original.':'Reanálisis modelado, no estación ni promedio de cuenca.'}<br>${ids.map(id=>{const source=sources.get(id),url=safeUrl(source?.url);return url?`<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(source.title??source.provider??id)} ↗</a>`:'';}).join(' · ')}</p>`;}).join('');
  }
  function change(event){const target=event.target;if(target.type==='checkbox'){target.checked?selected.add(target.value):selected.delete(target.value);}else if(target.dataset.multi==='area')area=target.value;else if(target.dataset.multi==='mode')mode=target.value;else if(target.dataset.multi==='scope')scope=target.value;render();}
  function click(event){const t=event.target.closest('[data-multi-date],[data-multi-point]');if(t)onSelectDate(t.dataset.multiDate??t.dataset.multiPoint);}
  function key(event){if(['Enter',' '].includes(event.key)&&event.target.dataset.multiPoint){event.preventDefault();onSelectDate(event.target.dataset.multiPoint);}}
  root.addEventListener('change',change);root.addEventListener('click',click);root.addEventListener('keydown',key);render();
  return {setDate(value){if(date!==value){date=value;render();}},setReservoir(value){if(area!==value){area=value;root.querySelector('[data-multi="area"]').value=value;render();}},destroy(){root.remove();}};
}
