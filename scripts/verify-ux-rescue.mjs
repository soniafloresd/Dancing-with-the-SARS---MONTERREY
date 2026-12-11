// Optional real-browser regression: npm install --prefix .cache/browser-tools --ignore-scripts playwright
// Run with the local server on 4173. Uses an isolated Chrome context; no personal profile.
import { chromium } from '../.cache/browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const output = new URL('../artifacts/ux-rescue/', import.meta.url);
await mkdir(output, {recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true});
const report = {checkedAt:new Date().toISOString(),checks:[],pageErrors:[],httpErrors:[],consoleErrors:[],viewports:[]};
let phase='normal';
const shot = name => fileURLToPath(new URL(name,output));
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>report.pageErrors.push(error.stack ?? error.message));
  page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push({phase,text:message.text()});});
  page.on('response',response=>{if(response.status()>=400)report.httpErrors.push({phase,url:response.url(),status:response.status()});});
  const ready = async () => { await page.locator('#app-status[data-full-status]').waitFor(); };
  const urbanReady = async () => { await page.locator('#urban-layer-status[data-state="ready"]').waitFor(); };
  const noRadar = async () => assert.equal(await page.locator('#aqua-map .leaflet-beforeRadar-pane img, #aqua-map .leaflet-afterRadar-pane img').count(),0);
  const onePlot = async () => assert.equal(await page.locator('#multivariable-chart .multi-plot svg').count(),1);
  const assertNoOverflow = async width => {
    const measured=await page.evaluate(()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth}));
    assert.ok(measured.documentWidth<=measured.viewport+1,JSON.stringify(measured));
    report.viewports.push({width,...measured});
  };
  await page.goto('http://127.0.0.1:4173/aqua.html',{waitUntil:'networkidle'}); await ready();
  assert.equal(await page.locator('#timeline-year').inputValue(),'2022');
  assert.equal(await page.locator('#timeline-year option').count(),new Date().getUTCFullYear()-1975+1);
  await noRadar(); await onePlot(); await assertNoOverflow(1440);
  await page.screenshot({path:shot('after-desktop.png')});
  await page.locator('.map-workspace').screenshot({path:shot('after-map-desktop.png')});
  await page.locator('#multivariable-chart').screenshot({path:shot('after-chart-desktop.png')});
  report.checks.push('Default 2022: two useful series, all calendar years, zero radar rasters on main map');

  await page.locator('#latest-evidence').click();
  for(const id of ['la-boca','cerro-prieto','el-cuchillo']) {
    await page.locator(`[data-area="${id}"]`).click();
    await page.waitForFunction(()=>[...document.querySelectorAll('#aqua-map .leaflet-afterWater-pane path')].some(path=>path.getAttribute('d')!=='M0 0'&&path.getBoundingClientRect().height>1));
    await noRadar();
    assert.match(await page.locator('#surface-date').textContent(),/2026/);
    await page.locator('.map-stage').screenshot({path:shot(`after-${id}.png`)});
  }
  for(const year of ['1975','1985','1995','2014','2022','2024','2025','2026']) {
    await page.locator('#timeline-year').selectOption(year);
    assert.equal(await page.locator('#timeline-date').textContent(),year); await noRadar();
  }
  await page.locator('#radar-details summary').click();
  await page.waitForFunction(()=>{const image=document.querySelector('#radar-preview-image');return image.complete&&image.naturalWidth>0&&!image.hidden;});
  await noRadar();
  assert.match(await page.locator('#radar-preview-caption').textContent(),/2026/);
  await page.locator('#radar-details summary').click();
  report.checks.push('Three reservoirs, historical/recent years and separate decoded original radar preview');

  await page.locator('#nav-city').click(); await urbanReady();
  assert.equal(await page.locator('#water-layer-control').isVisible(),false);
  assert.equal(await page.locator('#urban-layer-control').isVisible(),true);
  for(const year of ['1975','1980','1985','1990','1995','2020']) {
    await page.locator('#timeline-year').selectOption(year); await urbanReady();
    assert.match(await page.locator('#surface-date').textContent(),new RegExp(year));
    assert.equal(await page.locator('#aqua-map .leaflet-urban-pane img').count(),1);
  }
  await page.locator('#timeline-year').selectOption('2025'); await urbanReady();
  assert.match(await page.locator('#urban-layer-message').textContent(),/No hay observación disponible.*2020/);
  await page.locator('#layer-urban').uncheck();
  assert.equal(await page.locator('#aqua-map .leaflet-urban-pane img').count(),0);
  await page.locator('#layer-urban').check(); await urbanReady();
  for(const selector of ['.leaflet-control-zoom-in','.leaflet-control-zoom-in','.leaflet-control-zoom-out','.leaflet-control-zoom-out']) await page.locator(selector).click();
  await urbanReady();
  await page.locator('#timeline-year').selectOption('2020'); await urbanReady();
  await page.locator('.map-workspace').screenshot({path:shot('after-urban-desktop.png')});
  await page.locator('#compare-button').click(); await urbanReady();
  assert.equal(await page.locator('#aqua-map .leaflet-beforeUrban-pane img').count(),1);
  await page.locator('#compare-divider').focus(); await page.keyboard.press('ArrowRight');
  await page.locator('#compare-button').click(); await urbanReady();
  report.checks.push('Six GHSL epochs, held 2020 disclosure, independent toggle, zoom and authentic comparison');

  await page.route('**/data/urban/ghsl-built-1980.webp*',async route=>{await new Promise(resolve=>setTimeout(resolve,400));await route.continue();});
  for(const year of ['1980','1995','1975','2020']) await page.locator('#timeline-year').selectOption(year);
  await urbanReady();
  assert.match(await page.locator('#aqua-map .leaflet-urban-pane img').getAttribute('src'),/2020/);
  await page.unroute('**/data/urban/ghsl-built-1980.webp*');
  report.checks.push('Rapid date changes with a delayed image finish on the requested epoch');

  phase='injected-urban-failure'; let intercepted=0;
  await page.route('**/data/urban/ghsl-built-1985.webp*',route=>{intercepted++;return route.fulfill({status:503,body:'Intentional local browser test'});});
  await page.locator('#timeline-year').selectOption('1985');
  await page.waitForFunction(()=>document.querySelector('#urban-layer-status').dataset.state==='error'&&document.querySelector('#urban-layer-message').textContent.includes('Usa Reintentar'));
  assert.equal(intercepted,3);
  await page.unroute('**/data/urban/ghsl-built-1985.webp*');
  await page.locator('#urban-retry').click(); await urbanReady(); phase='normal';
  report.checks.push('Injected HTTP503: two automatic retries, visible error, manual retry recovers');

  await page.locator('#multivariable-chart [data-multi-preset="water"]').click(); await onePlot();
  await page.locator('[data-multi-legend="precipitation"]').click(); await onePlot();
  assert.equal(await page.locator('.multi-plot [data-multi-variable="precipitation"]').count(),0);
  await page.locator('[data-multi-legend="precipitation"]').click(); await onePlot();
  await page.locator('.multi-variable-picker summary').click();
  await page.locator('.multi-variables input[value="temperature"]').check(); await onePlot();
  assert.ok(await page.locator('.multi-plot [data-multi-variable="temperature"]').count()>0);
  await page.locator('.multi-variable-picker summary').click();
  await page.locator('.multi-plot [data-multi-point]').first().focus();
  assert.match(await page.locator('.multi-inspector').textContent(),/hm³|mm|°C/);
  await page.locator('[data-multi="mode"]').selectOption('raw'); await onePlot();
  await page.locator('[data-multi="mode"]').selectOption('normalized');
  await page.locator('[data-multi-preset="climate"]').click(); await onePlot();
  await page.locator('[data-multi-preset="urban"]').click(); await onePlot();
  await page.locator('#timeline-year').selectOption('1976');
  await page.locator('[data-multi="period"]').selectOption('year');
  assert.ok(await page.locator('[data-multi-availability]').filter({hasText:'Sin datos'}).count()>0);
  assert.equal(await page.locator('.multi-plot svg').count(),0);
  report.checks.push('One/two/three series, original tooltips, one compatible raw axis, three presets, compact no-data state');

  for(const width of [1024,768,390,320]) {
    await page.setViewportSize({width,height:844});
    await page.goto('http://127.0.0.1:4173/aqua.html',{waitUntil:'networkidle'}); await ready(); await assertNoOverflow(width);
    await page.locator('#experience-toggle').click();
    assert.equal(await page.locator('#experience-toggle').getAttribute('aria-pressed'),'true');
    await page.locator('#timeline-mode').selectOption('nisar');
    assert.match(await page.locator('#surface-value').textContent(),/GCOV/);
    await page.locator('#experience-toggle').click();
    if(width===390) {
      await page.goto('http://127.0.0.1:4173/aqua.html',{waitUntil:'networkidle'}); await ready();
      await page.screenshot({path:shot('after-mobile.png')});
      await page.locator('.hero-primary').click();
      await page.waitForFunction(()=>{
        const bounds=document.querySelector('#aqua-map').getBoundingClientRect();
        return bounds.top>=0 && bounds.top<150 && bounds.bottom>200;
      });
      await page.screenshot({path:shot('after-map-mobile.png')});
      await page.locator('.multi-plot').scrollIntoViewIfNeeded(); await page.screenshot({path:shot('after-chart-mobile.png')});
    }
  }
  report.checks.push('1440/1024/768/390/320 layouts without document overflow; advanced and NISAR controls remain functional');
  assert.deepEqual(report.pageErrors,[]);
  assert.deepEqual(report.httpErrors.filter(row=>row.phase==='normal'),[]);
  assert.deepEqual(report.consoleErrors.filter(row=>row.phase==='normal'),[]);
  report.passed=true;
} catch(error) { report.passed=false; report.failure=error.stack; process.exitCode=1; }
finally { await writeFile(new URL('browser-report.json',output),JSON.stringify(report,null,2)); await browser.close(); console.log(JSON.stringify(report,null,2)); }
