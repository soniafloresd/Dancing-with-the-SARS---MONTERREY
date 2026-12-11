import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { createGuide } from '../public/field-guide.mjs';

const read = async path => JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8'));
const sar = await read('/data/sar/index.json');
const storage = await read('/data/hydrology/storage.json');

function mount(t, options = {}) {
  const { window } = new JSDOM('<main></main>');
  t.after(() => window.close());
  const root = window.document.querySelector('main');
  const requests = [], explored = [];
  window.fetch = async url => {
    requests.push(url);
    return { ok: true, json: () => read(url) };
  };
  const { render } = createGuide(root, { sar, storage, onExplore: (...args) => explored.push(args), ...options });
  const find = selector => root.querySelector(selector);
  const click = name => find(`[data-${name}]`).click();
  const pick = i => click(`answer="${i}"`);
  return { window, root, render, requests, explored, click, pick, find };
}

test('all three dated La Boca masks render at one scale and selection survives translation', async t => {
  const { render, window, root, requests, explored, click, pick, find } = mount(t);
  render('en');
  assert.deepEqual(requests, ['01-09', '07-20', '11-17'].map(day => `/data/sar/la-boca-s1-2022-${day}/water.geojson`));
  const changed = new Promise(resolve => {
    const observer = new window.MutationObserver(() => {
      if (root.querySelectorAll('path').length === 3) { observer.disconnect(); resolve(); }
    });
    observer.observe(root, { childList: true, subtree: true });
  });
  await changed;
  const outlines = [...root.querySelectorAll('svg')];
  assert.ok(outlines.every(svg => svg.getAttribute('viewBox') === '0 0 100 100'));
  const height = svg => {
    const points = svg.querySelector('path').getAttribute('d').match(/\d+\.\d+/g).filter((_, i) => i % 2);
    return Math.max(...points) - Math.min(...points);
  };
  const [jan, jul, nov] = outlines.map(height);
  assert.ok(jul < jan && jan < nov && nov < 100);
  assert.deepEqual([...root.querySelectorAll('strong')].map(el => el.textContent), ['2.33 km²', '0.75 km²', '3.68 km²']);
  pick(2);
  assert.match(find('[role=status]').textContent, /Try again/);
  click('map');
  pick(1);
  render('es');
  assert.match(find('[role=status]').textContent, /¡Correcto!.*68%/);
  assert.equal(find('[aria-pressed=true]').dataset.answer, '1');
  assert.equal(requests.length, 3);
  click('map');
  assert.deepEqual(explored, [['la-boca', '2022-11-17'], ['la-boca', '2022-07-20']]);
});

test('same-day volume, rejection, keyboard focus, translation, exploration and restart', t => {
  const { render, root, explored, click, pick, find } = mount(t);
  render('es');
  click('next');
  assert.equal(root.ownerDocument.activeElement, find('h3'));
  assert.match(root.textContent, /13.81 hm³/);
  assert.doesNotMatch(root.textContent, /14.8/);
  pick(0);
  assert.match(find('[role=status]').textContent, /Inténtalo/);
  pick(1);
  render('en');
  assert.match(find('[role=status]').textContent, /13.81 million cubic meters/);
  click('map');
  click('next');
  assert.match(find('dl').textContent, /Cerro Prieto.*Failed quality check/);
  assert.doesNotMatch(find('dl').textContent, /0 km²/);
  pick(1);
  assert.match(find('[role=status]').textContent, /Zero would mean/);
  pick(0);
  click('back');
  assert.equal(find('[aria-pressed=true]').dataset.answer, '1');
  click('next');
  render('es');
  assert.match(find('[role=status]').textContent, /¡Correcto!.*falta un dato/);
  click('next');
  assert.deepEqual(explored, [['la-boca', '2022-01-09'], ['cerro-prieto', '2022-07-20']]);
  click('restart');
  assert.match(root.textContent, /Paso 1 de 3/);
  click('next');
  assert.equal(find('[aria-pressed=true]'), null);
});

test('missing or rejected evidence never substitutes a monthly value or a zero', t => {
  for (const options of [
    { storage: { observations: storage.observations.filter(row => row.date !== '2022-01-09') } },
    { sar: { observations: sar.observations.filter(row => row.quality !== 'failed_quality') } },
    { sar: { observations: [] } },
  ]) {
    const { render, root, requests } = mount(t, options);
    render('en');
    assert.match(root.textContent, /unavailable/);
    assert.equal(requests.length, 0);
  }
});

test('if one outline is unavailable all three area bars remain comparable', async t => {
  const { render, root, window } = mount(t);
  window.fetch = async () => ({ ok: false });
  render('es');
  await new Promise(resolve => setImmediate(resolve));
  const bars = [...root.querySelectorAll('.fg-plot i')].map(bar => parseFloat(bar.style.height));
  assert.equal(bars.length, 3);
  assert.equal(bars[2], 100);
  assert.ok(Math.abs(bars[1] / bars[0] - 0.7454 / 2.3294) < .0001);
});
