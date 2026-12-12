// With npm start running, recheck the Spanish observatory, including responsive card text.
import { chromium } from '../.cache/browser-tools/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const report = { executedAt: new Date().toISOString(), browser: browser.version(), checks: [] };
async function scan(width, view) {
  const violations = await page.evaluate(async () =>
    (await window.axe.run(document)).violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.target),
    })),
  );
  report.checks.push({ width, view, violations });
  if (violations.length) console.log(width, view, JSON.stringify(violations).slice(0, 500));
}
try {
  for (const width of [1440, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('http://127.0.0.1:4173/aqua.html');
    await page.waitForSelector('#app-status[data-full-status]');
    await page.waitForSelector('[data-forecast-anchor]');
    await page.addScriptTag({
      path: fileURLToPath(new URL('../.cache/browser-tools/node_modules/axe-core/axe.min.js', import.meta.url)),
    });
    await scan(width, 'reservoirs');
    await page.click('#explore-city-story');
    await page.selectOption('#timeline-year', '1995');
    await page.waitForSelector('#urban-layer-status[data-state="ready"]');
    await page.click('#advanced-analysis > summary');
    await page.click('[data-multi-preset="water"]');
    await scan(width, 'city and advanced analysis');
  }
  await writeFile('artifacts/inquiry/observatory-axe.json', JSON.stringify(report, null, 2) + '\n');
  if (report.checks.some((r) => r.violations.length)) process.exitCode = 1;
} finally {
  await browser.close();
}
