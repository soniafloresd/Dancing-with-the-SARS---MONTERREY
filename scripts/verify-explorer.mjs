// Optional integration suite. See docs/explorer.md for the isolated browser dependencies.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '../.cache/browser-tools/node_modules/playwright/index.mjs';
import { createServer } from '../src/server.mjs';

const browser = await chromium.launch({ channel: 'chrome' });
const server = createServer().listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port + '/';
const axe = fileURLToPath(new URL('../.cache/browser-tools/node_modules/axe-core/axe.min.js', import.meta.url));
const results = [];
try {
  for (const [width, lang] of [
    [1440, 'en'],
    [1280, 'es'],
    [1024, 'es'],
    [768, 'en'],
    [390, 'es'],
    [320, 'en'],
  ].flatMap(([w, l]) => [
    [w, l],
    [w, l === 'es' ? 'en' : 'es'],
  ])) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: width < 600 });
    page.setDefaultTimeout(6000);
    const errors = [];
    const checks = [];
    const consoleErrors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));
    const check = async (label) => {
      const result = await page.evaluate(async () => {
        const { violations } = await window.axe.run(document);
        const overflow = [
          document.documentElement,
          ...document.querySelectorAll('dialog[open],.dialog-body,.workspace'),
        ].some((el) => el.scrollWidth > el.clientWidth + 1);
        return { violations: violations.map((v) => [v.id, v.nodes.map((n) => n.target)]), overflow };
      });
      checks.push(label);
      assert.deepEqual(
        result,
        { violations: [], overflow: false },
        width + ' ' + label + ' ' + JSON.stringify(result),
      );
    };
    const open = (view) => page.click(`nav [data-open="${view}"]`);
    await page.goto(url + '?lang=' + lang);
    await page.addScriptTag({ path: axe });
    await page.waitForSelector('#key button:nth-child(2)');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForSelector('[data-refresh]');
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('img.optical')].length === 2 &&
        [...document.querySelectorAll('img.optical')].every((i) => i.complete && i.naturalWidth > 0),
    );
    const timing = await page.evaluate(() => ({
      readyMs: Math.round(performance.now()),
      domMs: Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd),
    }));
    await check('main');
    await page.click('[data-open=about]');
    await check('about');
    await page.keyboard.press('Escape');
    assert.match(await page.textContent('#context'), /35.57/);
    assert.equal(await page.locator('#map .leaflet-overlay-pane path').count(), 0);
    await page.focus('#divider');
    await page.keyboard.press('ArrowRight');
    assert.match(page.url(), /divider=51/);
    await page.click('#split');
    assert.equal(await page.locator('img.optical').count(), 1);
    await page.click('#split');
    for (const [id, selector] of [
      ['city', '#context input'],
      ['aquifer', '.budget'],
      ['future', '#context output'],
      ['rain', '[data-refresh]'],
    ]) {
      await page.click('[data-topic=' + id + ']');
      await page.waitForSelector(selector);
      await check(id);
    }
    assert.deepEqual(consoleErrors, []);
    await page.route('https://power.larc.nasa.gov/**', (route) => route.abort());
    await page.click('[data-refresh]');
    await page.waitForFunction(() =>
      /Refresh failed|Falló la actualización/.test(document.querySelector('#context').textContent),
    );
    assert.match(await page.textContent('#context'), /35.57/);
    const selected = page.locator('#dates [aria-pressed=true]');
    await selected.focus();
    await page.keyboard.press('ArrowRight');
    assert.match(page.url(), /date=2022-11-17/);
    assert.match(await page.textContent('#credit'), /Partly cloudy|Nubes parciales/);
    assert.equal(
      await selected.evaluate(
        (el) => document.activeElement === el && getComputedStyle(el).outlineStyle !== 'none',
      ),
      true,
    );
    await page.keyboard.press('ArrowLeft');
    await page.click('#expand');
    await check('expanded');
    await page.keyboard.press('Escape');
    await page.click('#radar');
    await page.waitForSelector('img.backscatter');
    await page.click('#satellite');
    await page.waitForSelector('img.optical');
    await page.click('#key button');
    assert.equal(await page.getAttribute('#key button', 'aria-pressed'), 'false');
    await page.click('#key button');
    await page.selectOption('#baseline', '');
    assert.equal(await page.locator('.bars').count(), 0);
    await page.selectOption('#baseline', '2022-01-09');
    await open('research');
    await page.waitForSelector('.rs-scene');
    await check('research');
    await page.click('.experiment summary');
    await page.selectOption('.experiment select', 'plus1DbKm2');
    assert.match(await page.textContent('.trial-output'), /-28.6%/);
    await check('diagnostic');
    await page.click('#research details:not(.experiment) summary');
    await check('methods');
    const [raster] = await Promise.all([
      page.waitForEvent('download'),
      page.click('a[download][href$="07-20.tif"]'),
    ]);
    const bytes = await readFile(await raster.path());
    const expected = JSON.parse(
      await readFile(new URL('../public/data/diagnostics/la-boca-2022.json', import.meta.url), 'utf8'),
    );
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.observations[1].mask.sha256);
    for (const type of ['json', 'csv']) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.click(`.rs-downloads a[download$=".${type}"]`),
      ]);
      const data = await readFile(await download.path(), 'utf8');
      if (type === 'json') {
        const { current, before } = JSON.parse(data);
        assert.equal(current.radar.value, 0.7454);
        assert.equal(current.storage.date, '2022-06');
        assert.equal(before.radar.value, 2.3294);
      } else assert.match(data, /0\.7454,km2,processed_unvalidated/);
    }
    await page.route('https://cmr.earthdata.nasa.gov/**', (route) =>
      route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' } }),
    );
    await page.click('#research section button');
    await page.waitForFunction(() =>
      /Could not refresh|No se pudo actualizar/.test(
        document.querySelector('#research section [role=status]').textContent,
      ),
    );
    assert.match(await page.textContent('.rs-scene'), /17%/);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.open), 'research');
    await open('learn');
    for (const [step, answer] of [0, 1, 1, 0, 1].entries()) {
      if (step === 1) {
        for (const id of [1, 2, 0]) await page.click('[data-image="' + id + '"]');
      }
      await page.click(`[data-answer="${answer}"]`);
      await page.waitForSelector('.fg-success');
      await check('guide');
      await page.click('[data-next]');
    }
    assert.match(page.url(), /area=cerro-prieto&date=2022-07-20/);
    await page.click(lang === 'es' ? '#en' : '#es');
    assert.match(page.url(), /area=cerro-prieto&date=2022-07-20/);
    assert.match(await page.textContent('#readings'), /unknown, not zero|no es cero/);
    await check('rejected');
    await page.click('[data-area="el-cuchillo"]');
    await selected.press('Home');
    assert.match(await page.textContent('.storage'), /No prior record|Sin registro anterior/);
    await check('earliest');
    if (width === 1440) {
      await page.click('#full');
      await page.waitForSelector('#app-status[data-full-status]');
      assert.equal(await page.textContent('#selected-name'), 'El Cuchillo');
      assert.match(await page.inputValue('#observation-date'), /^2015-11-18/);
      await page.click('#back-to-explorer');
      await page.waitForSelector('#readings h2');
      assert.equal(await page.textContent('#readings h2'), 'El Cuchillo');
    }
    assert.deepEqual(errors, []);
    const unexpected = consoleErrors.filter((s) => !/Failed to load resource.*(503|ERR_FAILED)/.test(s));
    assert.deepEqual(unexpected, []);
    results.push({
      width,
      lang,
      checks,
      timing,
      pageErrors: errors,
      unexpectedConsole: unexpected,
      simulatedErrors: consoleErrors.length,
    });
    console.log(width, lang, 'passed');
    await page.close();
  }
  await mkdir('artifacts/inquiry', { recursive: true });
  await writeFile(
    'artifacts/inquiry/browser.json',
    JSON.stringify({ browser: browser.version(), executedAt: new Date().toISOString(), results }, null, 2) + '\n',
  );
} finally {
  await browser.close();
  server.close();
}
