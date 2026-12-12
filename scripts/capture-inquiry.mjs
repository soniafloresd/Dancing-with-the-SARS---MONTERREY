import { chromium } from '../.cache/browser-tools/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ channel: 'chrome' });
const label = 'after';
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const shot = async (n) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
  await page.screenshot({ path: `artifacts/inquiry/${label}-${n}.png` });
};
await page.goto('http://127.0.0.1:4173/');
await page.waitForSelector('#key button');
await page.waitForSelector('[data-refresh]');
await page.waitForFunction(
  () =>
    [...document.querySelectorAll('img.optical')].length === 2 &&
    [...document.querySelectorAll('img.optical')].every((i) => i.naturalWidth > 0),
);
await shot('desktop');
await page.locator('.connections').screenshot({ path: 'artifacts/inquiry/rainfall.png' });
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
for (const name of ['learn', 'research']) {
  await page.click('nav [data-open=' + name + ']');
  await shot(name);
  if (name === 'research') {
    await page.click('.experiment summary');
    await page.selectOption('.experiment select', 'plus1DbKm2');
    await page.locator('.experiment summary').evaluate((s) => s.scrollIntoView());
    await shot('sensitivity');
  } else {
    await page.click('[data-answer="0"]');
    await page.click('[data-next]');
    await page.click('[data-image="1"]');
    await shot('lesson-radar');
  }
  await page.keyboard.press('Escape');
}
await page.setViewportSize({ width: 390, height: 844 });
await page.click('#es');
await shot('mobile');
await page.setViewportSize({ width: 320, height: 740 });
await shot('small');
await page.setViewportSize({ width: 1440, height: 960 });
await page.goto('http://127.0.0.1:4173/aqua.html');
await page.waitForSelector('#app-status[data-full-status]');
await shot('observatory');
await browser.close();
