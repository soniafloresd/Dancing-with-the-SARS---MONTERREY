import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { createUrbanStory } from '../public/aqua-urban-story.mjs';
import { number } from '../public/aqua-data.mjs';
const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const urban = await read('../public/data/urban/index.json');
const storage = await read('../public/data/hydrology/storage.json');

test('urban comparison uses two real GHSL epochs and one unchanged geographic extent', () => {
  const dom = new JSDOM('<div id="urban"></div><div id="city-water-summary"></div>');
  try {
    const element = dom.window.document.querySelector('#urban');
    createUrbanStory(element, { urban, storage });
    assert.equal(element.querySelector('#urban-before-year').value, '1975');
    assert.equal(element.querySelector('#urban-after-year').value, '2020');
    assert.equal(element.querySelectorAll('.urban-built-image').length, 2);
    assert.equal(element.querySelectorAll('.urban-context-image').length, 2);
    assert.match(element.querySelector('.urban-built-image').src, /ghsl-built-1975/);
    assert.match(element.querySelector('.urban-context-note').textContent, /2026.*no una imagen histórica/);
    assert.equal(element.querySelector('#urban-before-year').options.length, 6);
    assert.equal(element.querySelector('option[value="2010"]'), null);
    assert.ok(element.textContent.includes(number(263.569946 - 95.959403, 1)));
    const before = element.querySelector('#urban-before-year');
    before.value = '1995'; before.dispatchEvent(new dom.window.Event('change'));
    assert.match(element.querySelector('.urban-built-image').src, /ghsl-built-1995/);
    assert.match(element.querySelector('.urban-comparison-title').textContent, /1995 vs. Monterrey en 2020/);
    assert.ok(element.textContent.includes(number(137.853788, 1)));
    const after = element.querySelector('#urban-after-year');
    after.value = '1995'; after.dispatchEvent(new dom.window.Event('change'));
    assert.match(element.querySelector('.urban-change').textContent, /misma época/);
    const toggle = element.querySelector('.urban-overlay-toggle input');
    toggle.checked = false; toggle.dispatchEvent(new dom.window.Event('change'));
    assert.equal(element.classList.contains('urban-overlay-hidden'), true);
    const image = element.querySelector('.urban-built-image'); image.dispatchEvent(new dom.window.Event('error'));
    assert.equal(image.hidden, true);
    assert.equal(element.querySelector('.urban-image-error').hidden, false);
    image.dispatchEvent(new dom.window.Event('load'));
    assert.equal(image.hidden, false);
  } finally { dom.window.close(); }
});

test('urban comparison never creates a missing epoch or sums incompatible reservoir dates', () => {
  const dom = new JSDOM('<div id="urban"></div><div id="city-water-summary"></div>');
  try {
    const element = dom.window.document.querySelector('#urban');
    createUrbanStory(element, { urban, storage: { observations: storage.observations.filter(row => row.areaId !== 'la-boca') } });
    assert.match(dom.window.document.querySelector('#city-water-summary').textContent, /No hay un corte oficial compatible/);
    createUrbanStory(element, { urban: { ...urban, observations: [urban.observations[0]] }, storage });
    assert.equal(element.querySelectorAll('img').length, 0);
    assert.match(element.textContent, /Faltan dos épocas/);
  } finally { dom.window.close(); }
});

test('the product has four working anchor destinations and advanced comparison starts closed at the end', async () => {
  const html = await readFile(new URL('../public/aqua.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html);
  try {
    const document = dom.window.document;
    const links = [...document.querySelectorAll('.topbar nav a')];
    assert.deepEqual(links.map(link => link.textContent), ['Explorar', 'Entender', 'Predecir', 'Actuar']);
    for (const link of links) assert.ok(document.querySelector(link.getAttribute('href')));
    assert.equal(document.querySelector('#advanced-analysis').tagName, 'DETAILS');
    assert.equal(document.querySelector('#advanced-analysis').open, false);
    assert.equal(document.querySelector('main > section:last-child #multivariable-chart')?.id, 'multivariable-chart');
    assert.equal(document.querySelectorAll('#multivariable-chart').length, 1);
    assert.equal(document.querySelector('#forecast-title').textContent, '¿Tendremos suficiente agua?');
    assert.match(document.querySelector('#ciudad').textContent, /no mide el agua/);
    assert.equal(document.querySelectorAll('.story-choices article').length, 2);
    assert.equal(document.querySelector('#explore-water-story').getAttribute('href'), '#explorar');
    assert.equal(document.querySelector('#explore-city-story').getAttribute('href'), '#explorar');
    assert.ok(document.querySelector('#demand-module'));
    assert.equal(document.querySelector('#requested-date'), null);
    assert.deepEqual([...document.querySelector('#timeline-mode').options].map(option => option.value), ['radar', 'nisar', 'urban', 'storage']);
    assert.ok(document.querySelector('#timeline-mode').closest('[data-advanced]'));
    assert.equal(document.querySelector('label[for="timeline-mode"]').textContent, 'Otras fuentes del mapa');
    assert.ok(document.querySelector('#map-view-water').closest('[data-advanced]'));
  } finally { dom.window.close(); }
});

test('urban satellite reference is omitted if the geographic extent does not match', () => {
  const dom = new JSDOM('<div id="urban"></div>');
  try {
    const mismatched = structuredClone(urban);
    mismatched.layers.find(layer => layer.id === 'satellite-monterrey').bounds = [[0,0],[1,1]];
    createUrbanStory(dom.window.document.querySelector('#urban'), { urban:mismatched, storage });
    assert.equal(dom.window.document.querySelectorAll('.urban-context-image').length, 0);
  } finally { dom.window.close(); }
});
