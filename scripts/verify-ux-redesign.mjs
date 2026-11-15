// Real-browser acceptance checks. Uses an isolated browser, never a personal profile.
// npm install --prefix .cache/browser-tools --ignore-scripts playwright
// AQUA_URL defaults to the normal local server; AQUA_BEFORE_URL optionally captures the prior version.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '../.cache/browser-tools/node_modules/playwright/index.mjs');
const output = new URL('../artifacts/ux-redesign/', import.meta.url);
await mkdir(output, { recursive: true });
const report = { checkedAt: new Date().toISOString(), passed: false, checks: [], pageErrors: [], consoleErrors: [], httpErrors: [], screenshots: [] };
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(20000);
  const capture = async (name, locator = page) => {
    await locator.screenshot({ path: fileURLToPath(new URL(name, output)) }); report.screenshots.push(name);
  };
  if (process.env.AQUA_BEFORE_URL) {
    await page.goto(process.env.AQUA_BEFORE_URL); await page.locator('#app-status[data-full-status]').waitFor();
    await capture('before-desktop.png');
    await page.locator('#timeline-year').selectOption('1995');
    await capture('before-map-1995.png', page.locator('.map-workspace'));
    await page.setViewportSize({ width: 390, height: 844 }); await capture('before-mobile.png');
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  page.on('pageerror', error => report.pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.consoleErrors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) report.httpErrors.push({ status: response.status(), url: response.url() }); });
  const url = process.env.AQUA_URL || 'http://127.0.0.1:4173/';
  await page.goto(url); await page.locator('#app-status[data-full-status]').waitFor();
  const readyImages = async selector => page.waitForFunction(selector => [...document.querySelectorAll(selector)].every(image => image.complete && image.naturalWidth > 0), selector);
  assert.deepEqual(await page.locator('.topbar nav a').allTextContents(), ['Explorar', 'Entender', 'Predecir', 'Actuar']);
  assert.equal(await page.locator('#advanced-analysis').evaluate(element => element.open), false);
  await readyImages('#aqua-map .leaflet-satellite-pane img');
  await capture('after-desktop.png');
  for (const link of await page.locator('.topbar nav a').all()) {
    const href = await link.getAttribute('href'); await link.click();
    assert.equal(new URL(page.url()).hash, href);
  }
  report.checks.push('Four functional navigation destinations; advanced comparison closed initially');
  const latest = await page.locator('[data-forecast-anchor]').textContent();
  assert.match(latest, /3 nov 2026/);
  assert.match(await page.locator('[data-forecast-value]').textContent(), /38[.,]7/);
  assert.equal(await page.locator('[data-forecast-mode="current"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.aq-forecast-method').evaluate(element => element.open), false);
  await capture('after-forecast-desktop.png', page.locator('#pronostico'));
  for (const year of ['1995', '2016']) {
    await page.locator('#timeline-year').selectOption(year);
    assert.equal(await page.locator('#surface-date').isVisible(), false);
    assert.equal(await page.locator('.area-metric').isVisible(), false);
    assert.equal(await page.locator('#surface-empty').textContent(), 'No tenemos una observación radar para este año.');
    assert.equal(await page.locator('#aqua-map .leaflet-afterWater-pane path').count(), 0);
    assert.equal(await page.locator('[data-forecast-anchor]').textContent(), latest);
  }
  await page.locator('#timeline-year').selectOption('1995');
  await capture('after-map-1995.png', page.locator('.map-workspace'));
  await page.locator('#available-radar-dates').click();
  assert.equal(await page.locator('#radar-available-dates').isVisible(), true);
  await page.locator('#map-view-urban').click();
  await page.locator('#urban-layer-status[data-state="ready"]').waitFor();
  assert.equal(await page.locator('#timeline-year').inputValue(), '1995');
  await page.locator('#layer-urban').uncheck();
  assert.equal(await page.locator('#aqua-map .leaflet-urban-pane img').count(), 0);
  await page.locator('#layer-urban').check();
  await page.locator('#urban-layer-status[data-state="ready"]').waitFor();
  await capture('after-map-urban.png', page.locator('.map-workspace'));
  await page.locator('#map-view-water').click(); await page.locator('#timeline-year').selectOption('2022');
  await page.waitForFunction(() => document.querySelectorAll('#aqua-map .leaflet-afterWater-pane path').length > 0);
  await capture('after-map-water.png', page.locator('.map-workspace'));
  report.checks.push('1995 and 2016 without SAR dates or masks; independent GHSL and dated water recovery');
  await page.locator('#ciudad').scrollIntoViewIfNeeded(); await readyImages('.urban-map-image img');
  await page.locator('#urban-before-year').selectOption('1995'); await readyImages('.urban-map-image img');
  await capture('after-city.png', page.locator('#ciudad'));
  report.checks.push('Authentic GHSL before/after images and official INEGI indicator');
  await page.locator('#advanced-analysis > summary').click();
  for (const preset of ['water', 'climate', 'urban']) {
    await page.locator(`[data-multi-preset="${preset}"]`).click();
    assert.equal(await page.locator('.multi-plot svg').count(), 1);
    const domain = await page.locator('.multi-plot svg').evaluate(svg => Object.fromEntries(['min', 'max', 'observedMin', 'observedMax'].map(key => [key, Number(svg.dataset[key])])));
    assert.ok(domain.max - domain.min <= Math.max(2 * 86400000, (domain.observedMax - domain.observedMin) * 1.061));
  }
  assert.equal(await page.locator('.multi-coverage-note').isVisible(), true);
  await capture('after-advanced.png', page.locator('#multivariable-chart'));
  await page.locator('#advanced-analysis > summary').click();
  report.checks.push('Three presets, one plot, observed interval plus small margin and incomplete coverage warning');
  await page.locator('[data-forecast-mode="historical"]').click();
  await page.locator('[data-forecast-control="date"]').fill('2022-06-30');
  await page.locator('[data-forecast-control="date"]').press('Tab');
  assert.match(await page.locator('[data-forecast-anchor]').textContent(), /2022/);
  await page.locator('[data-forecast-mode="current"]').click();
  assert.equal(await page.locator('[data-forecast-anchor]').textContent(), latest);
  for (const profile of ['citizen', 'farmer']) {
    await page.locator(`[data-advisory-profile="${profile}"]`).click();
    assert.equal(await page.locator('.aq-advisory-quick li').count(), 2);
    await capture(`after-actions-${profile}.png`, page.locator('#acciones'));
  }
  report.checks.push('Latest official defaults, separate historical mode and both short advisory profiles');
  for (const width of [1440, 1024, 768, 390, 375, 320]) {
    await page.setViewportSize({ width, height: 844 }); await page.goto(url); await page.locator('#app-status[data-full-status]').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `Horizontal overflow at ${width}px: ${overflow}`);
    if (width === 390) {
      await capture('after-mobile.png');
      await page.locator('#timeline-year').selectOption('1995'); await capture('after-map-mobile.png', page.locator('.map-workspace'));
      await page.locator('.topbar nav a[href="#pronostico"]').click(); await capture('after-forecast-mobile.png');
      await page.locator('#advanced-analysis > summary').click();
      assert.equal(await page.locator('.multi-plot svg').count(), 0); // selected 1995 has no initial water/rain
      await page.locator('[data-multi-preset="water"]').click();
      assert.equal(await page.locator('.multi-plot svg').count(), 1);
      await capture('after-advanced-mobile.png', page.locator('#multivariable-chart'));
    }
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  report.checks.push('Six desktop/tablet/mobile widths plus landscape and reduced motion');
  assert.deepEqual(report.pageErrors, []); assert.deepEqual(report.consoleErrors, []); assert.deepEqual(report.httpErrors, []);
  report.passed = true;
} catch (error) { report.failure = error.stack; process.exitCode = 1; }
finally { await writeFile(new URL('browser-report.json', output), JSON.stringify(report, null, 2)); await browser?.close(); console.log(JSON.stringify(report, null, 2)); }
