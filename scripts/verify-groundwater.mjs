import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const url = process.env.AQUA_URL || 'http://127.0.0.1:4175/aqua.html';
const output = new URL('../artifacts/groundwater/', import.meta.url);
await mkdir(output, { recursive: true });
const report = { checkedAt: new Date().toISOString(), url, passed: false, browserLaunched: false, checks: [], screenshots: [], pageErrors: [], consoleErrors: [], stage: 'launch' };
let browser;
try {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '../.cache/browser-tools/node_modules/playwright/index.mjs');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  report.browserLaunched = true;
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  page.on('pageerror', error => report.pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.consoleErrors.push(message.text()); });
  report.stage = 'official map and balance';
  await page.goto(url);
  await page.locator('#groundwater-module[aria-busy="false"]').waitFor();
  const index = await (await page.request.get(new URL('/data/groundwater/index.json', url).href)).json();
  const geometry = await (await page.request.get(new URL('/data/groundwater/aquifers.geojson', url).href)).json();
  await page.locator('#explore-groundwater-story').click();
  assert.equal(new URL(page.url()).hash, '#subsuelo');
  assert.equal(await page.locator('[data-gw-select]').inputValue(), '1906');
  assert.equal(await page.locator('[data-gw-select] option').count(), index.records.length);
  assert.equal(await page.locator('[data-gw-map] path[role="button"]').count(), geometry.features.length);
  assert.match(await page.locator('[data-gw-availability]').textContent(), /-12[.,]386.*hm³\/año/);
  assert.match(await page.locator('.gw-publication').textContent(), /2023/);
  assert.match(await page.locator('[data-gw-geometry-source]').textContent(), /2023/);
  assert.equal(await page.locator('.gw-method').evaluate(element => element.open), false);
  for (const item of index.records) {
    await page.locator('[data-gw-select]').selectOption(item.id);
    assert.ok((await page.locator('.gw-summary h3').textContent()).length > 0);
    assert.equal(await page.locator('.gw-publication a').getAttribute('href'), item.sourceUrl);
    assert.match(await page.locator('[data-gw-availability]').textContent(), /[0-9].*hm³\/año/);
  }
  await page.locator('[data-gw-all]').click();
  await page.locator('[data-gw-select]').selectOption('1906');
  report.checks.push('Official boundaries, all published balances, dates and source links');
  await page.locator('[data-gw-radar]').click();
  assert.equal(await page.locator('[data-gw-radar-explanation]').isVisible(), true);
  assert.match(await page.locator('[data-gw-radar-explanation]').textContent(), /indirecta/);
  await page.locator('[data-gw-radar]').click();
  await page.locator('.gw-method summary').click();
  assert.equal(await page.locator('.gw-future button').isDisabled(), true);
  await page.locator('.gw-method summary').click();
  report.checks.push('Radar explanation and unavailable exploratory recharge remain honest');
  report.stage = 'desktop and mobile layout';
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 });
    await page.locator('#subsuelo').scrollIntoViewIfNeeded();
    const sizes = await page.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth }));
    assert.ok(sizes.document <= sizes.width + 1, `Horizontal overflow at ${width}px`);
    const name = `aquifers-${width}.png`;
    await page.locator('#subsuelo').screenshot({ path: fileURLToPath(new URL(name, output)) });
    report.screenshots.push(name);
  }
  report.checks.push('Desktop, 390px and 320px layout without document overflow');
  assert.deepEqual(report.pageErrors, []);
  assert.deepEqual(report.consoleErrors, []);
  report.stage = 'missing balances and recovery';
  await page.route('**/data/groundwater/index.json', route => route.fulfill({ status: 503, body: 'Test outage' }));
  await page.reload(); await page.locator('#groundwater-module[aria-busy="false"]').waitFor();
  assert.match(await page.locator('[data-gw-availability]').textContent(), /No publicado/);
  assert.ok(await page.locator('[data-gw-map] path[role="button"]').count());
  assert.match(await page.locator('[data-gw-geometry-source]').textContent(), /2023/);
  await page.unroute('**/data/groundwater/index.json');
  await page.locator('[data-gw-retry]').click();
  await page.locator('#groundwater-module[aria-busy="false"]').waitFor();
  assert.match(await page.locator('[data-gw-availability]').textContent(), /-12[.,]386/);
  report.checks.push('Deliberate HTTP503 never becomes zero; geometry provenance survives and retry restores balance');
  report.passed = true; report.stage = 'complete';
} catch (error) {
  report.failure = String(error.stack || error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await writeFile(new URL('browser-report.json', output), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
