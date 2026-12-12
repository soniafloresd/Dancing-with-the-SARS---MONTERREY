// Real Chrome, fresh context. Use --live to exercise public NASA services.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '../.cache/browser-tools/node_modules/playwright/index.mjs';
import { createServer } from '../src/server.mjs';

const browser = await chromium.launch({ channel: 'chrome' });
const server = createServer().listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port + '/';
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  reducedMotion: 'reduce',
  permissions: ['clipboard-read', 'clipboard-write'],
});
const p = await context.newPage();
p.setDefaultTimeout(8000);
const report = {
  executedAt: new Date().toISOString(),
  browser: browser.version(),
  checks: [],
  live: {},
  errors: [],
};
const passed = (msg) => {
  report.checks.push(msg);
  console.log(msg);
};
p.on('pageerror', (err) => report.errors.push(err.message));
const remote = [];
p.on('request', (req) => {
  if (req.url().startsWith('https://')) remote.push(new URL(req.url()).hostname);
});
const ready = () =>
  Promise.all([p.waitForSelector('#key button:nth-child(2)'), p.waitForSelector('[data-refresh]')]);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const open = () => p.click('nav [data-open=research]');
const close = () => p.keyboard.press('Escape');
try {
  await p.goto(url);
  await ready();
  await p.click('#es');
  await ready();
  await p.click('#en');
  await ready();
  await open();
  await p.waitForSelector('.rs-scene');
  assert.deepEqual(remote, []);
  passed('Local first load, both languages and Research without external traffic');
  if (process.argv.includes('--live')) {
    async function probe(key, url, button, status) {
      const [resp] = await Promise.all([
        p.waitForResponse(url, { timeout: 20000 }).catch(() => null),
        p.click(button),
      ]);
      await p.waitForFunction(
        (sel) =>
          /Live for this date|Live query|Saved query|unavailable|retained/.test(
            document.querySelector(sel)?.textContent,
          ),
        status,
        { timeout: 18000 },
      );
      report.live[key] = { http: resp?.status() ?? null, status: await p.textContent(status) };
      console.log(key, report.live[key]);
    }
    await probe(
      'cmr',
      'https://cmr.earthdata.nasa.gov/**',
      '#research section button',
      '#research section [role=status]',
    );
    assert.match(await p.textContent('.rs-scene'), /HLS.L30.T14RLP.2022203T171018/);
    await close();
    await probe('power', 'https://power.larc.nasa.gov/**', '[data-refresh]', '#context [role=status]');
    assert.match(await p.textContent('#context'), /35.57/);
  } else await close();

  await p.locator('#map').scrollIntoViewIfNeeded();
  const bounds = await p.locator('#map').boundingBox();
  await p.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await p.mouse.down();
  await p.mouse.move(bounds.x + bounds.width * 0.75, bounds.y + bounds.height / 2, { steps: 10 });
  await p.mouse.up();
  assert(Math.abs(Number(await p.inputValue('#divider')) - 75) <= 1);
  await p.click('#zoom-in');
  await p.click('#center');
  assert.equal(await p.locator('#map [style*="clip-path: polygon"]').count(), 2);
  await p.click('[data-topic=city]');
  await p.focus('#context input');
  await p.keyboard.press('ArrowRight');
  await p.reload();
  await p.waitForSelector('#context input');
  assert.equal(await p.inputValue('#context input'), '110');
  await p.goto(url);
  await ready();
  passed('Pointer drag, zoom, map reset, keyboard demand assumption and permalink');
  await p.click('#play');
  await p.waitForURL(/date=2022-11-17/);
  await p.click('#play');
  assert.match(await p.getAttribute('#play', 'aria-label'), /Play/);
  assert.match(p.url(), /compare=2022-07-20/);
  await p.click('#radar');
  await p.selectOption('#baseline', '2022-01-09');
  await p.focus('#divider');
  await p.keyboard.press('ArrowLeft');
  await p.waitForSelector('#key button:nth-child(2)');
  await p.click('#key button');
  await p.click('[data-topic=future]');
  await p.click('#share');
  const shared = p.url();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), shared);
  await p.reload();
  await p.waitForSelector('#key button:nth-child(2)');
  assert.equal(p.url(), shared);
  assert.equal(await p.inputValue('#divider'), '49');
  assert.equal(await p.getAttribute('#key button', 'aria-pressed'), 'false');
  assert.match(await p.textContent('#context'), /78/);
  await p.click('#full');
  await p.waitForSelector('#app-status[data-full-status]');
  await p.click('#back-to-explorer');
  await p.waitForSelector('#key button:nth-child(2)');
  assert.equal(new URL(p.url()).search, new URL(shared).search);
  passed(
    'Playback, pinned baseline, clipboard, reload and observatory preserve radar, masks, divider and scenario',
  );

  await p.goto(url);
  await ready();
  await context.setOffline(true);
  await p.waitForSelector('#network');
  await p.click('[data-refresh]');
  await p.waitForFunction(() =>
    /retained|failed/.test(document.querySelector('#context [role=status]').textContent),
  );
  assert.match(await p.textContent('#context'), /35.57/);
  assert.match(await p.textContent('#readings'), /0.75/);
  await p.click('#key button');
  await context.setOffline(false);
  await p.waitForSelector('#network', { state: 'hidden' });
  passed('Browser offline after loading retains readings, overlay controls and rainfall, then reconnects');

  const delayed = '**/la-boca-s1-2022-11-17/water.geojson';
  await p.route(delayed, async (route) => {
    await delay(900);
    await route.continue();
  });
  await p.focus('#dates [aria-pressed=true]');
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('ArrowLeft');
  await p.waitForSelector('#key button:nth-child(2)');
  await delay(1050);
  assert.match(await p.textContent('#stamp'), /January 9/);
  assert.doesNotMatch(await p.textContent('#key'), /Nov/);
  assert.match(await p.textContent('#readings'), /2.33/);
  await p.unroute(delayed);
  passed('Delayed November mask cannot overwrite rapid navigation back to January');

  const fail = (r) => r.fulfill({ status: 503, body: 'unavailable' });
  const metadata = '**/la-boca-s1-2022-07-20/metadata.json';
  await p.route(metadata, fail);
  await p.goto(url);
  await ready();
  await open();
  await p.waitForSelector('#research [role=alert]');
  assert.equal(await p.locator('#research a[download]').count(), 0);
  await p.unroute(metadata);
  await p.click('#research button');
  await p.waitForSelector('.rs-scene');
  await close();
  passed('Missing metadata blocks export, Retry restores the verified record');
  const mask = '**/la-boca-s1-2022-07-20/water.geojson';
  await p.route(mask, fail);
  await p.reload();
  await p.waitForSelector('#map-error');
  await p.unroute(mask);
  await p.click('#radar');
  await ready();
  assert.equal(await p.isVisible('#map-error'), false);
  passed('Failed mask is visible and retried on layer change');
  const diag = '**/diagnostics/la-boca-2022.json';
  await p.route(diag, (r) => r.fulfill({ json: { observations: {} } }));
  await p.reload();
  await ready();
  await open();
  await p.waitForSelector('.rs-scene');
  assert.equal(await p.locator('.experiment').count(), 0);
  assert.equal(await p.locator('.rs-downloads a').count(), 3);
  await close();
  await p.unroute(diag);
  passed('Malformed optional trials leave original research downloads usable');
  const catalog = '**/data/sar/index.json';
  await p.route(catalog, fail);
  await p.reload();
  await p.waitForSelector('#loading a');
  await p.unroute(catalog);
  await p.click('#loading a');
  await ready();
  passed('Missing SAR catalog gives retry, restored without changing selection');
  const cdp = await context.newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: 500000,
    uploadThroughput: 100000,
  });
  p.setDefaultTimeout(30000);
  await p.goto(url);
  await ready();
  await p.waitForFunction(
    () =>
      document.querySelectorAll('img.optical').length === 2 &&
      [...document.querySelectorAll('img.optical')].every((i) => i.naturalWidth > 0),
  );
  report.slow = {
    latencyMs: 150,
    bytesPerSecond: 500000,
    readyMs: Math.round(await p.evaluate(() => performance.now())),
  };
  const tree = await cdp.send('Accessibility.getFullAXTree');
  for (const [role, pattern] of [
    ['slider', /earlier image/],
    ['button', /Radar.*Jul 20/],
    ['group', /Radar acquisitions/],
  ]) {
    assert(
      tree.nodes.some((n) => n.role?.value === role && pattern.test(n.name?.value)),
      role + ' ' + pattern,
    );
  }
  passed('Cold throttled load with images, plus accessible names and roles in Chrome tree');
  assert.deepEqual(report.errors, []);
  await mkdir('artifacts/inquiry', { recursive: true });
  await writeFile('artifacts/inquiry/reliability.json', JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser.close();
  server.close();
}
