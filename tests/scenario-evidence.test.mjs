import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createContext } from '../public/context.mjs';
import { scenarioEvidence } from '../public/scenario-evidence.mjs';

const storage = JSON.parse(await readFile(new URL('../public/data/hydrology/storage.json', import.meta.url)));
const scenario = (date) => scenarioEvidence(storage, 'la-boca', date);

test('the November case retains the August observation separately from the September estimate', () => {
  const p = scenario('2022-11-17T00:42:29Z');
  assert.equal(p.input.id, 'nl-statistical-annex-2022-la-boca-2022-08');
  assert.equal(p.input.date, '2022-08');
  assert.equal(p.input.quality, 'observed');
  assert.equal(p.source.id, p.input.sourceId);
  assert.equal(p.source.evidence.access, 'official_document_indexed_text');
  assert.equal(p.inputAgeDays, 78);
  assert.equal(p.inputAgeBasis, 'minimum');
  assert.equal(p.forecastOrigin, '2022-11-17');
  assert.equal(p.targetDate, '2022-12-17');
  assert.equal(p.horizonDays, 30);
  assert.equal(p.projectedStorage, 2.4);
  assert.equal(p.unit, 'hm3');
  assert.equal(p.quality, 'hypothetical');
  assert.equal(scenario('2026-07-18').inputAgeDays, 321);
});

test('day precision, month cutoffs and absent observations survive export', () => {
  const daily = scenario('2022-01-09');
  assert.equal(daily.inputAgeBasis, 'calendar_day');
  assert.equal(daily.inputAgeDays, 0);
  assert.equal(daily.projectedStorage, 13.81);
  assert.equal(scenario('2022-07-20').input.date, '2022-06');
  const missing = JSON.parse(JSON.stringify(scenario('2015-11-18')));
  assert.equal(missing.quality, 'unavailable');
  for (const field of ['input', 'source', 'inputAgeBasis', 'inputAgeDays', 'projectedStorage']) {
    assert.equal(missing[field], null);
  }
});

test('missing sources and ambiguous observations cannot silently yield a citation', () => {
  const { input } = scenario('2022-11-17');
  assert.throws(() => scenarioEvidence({ observations: [input], sources: [] }, 'la-boca', '2022-11-17'), /source/);
  assert.throws(
    () =>
      scenarioEvidence(
        {
          observations: [input, { ...input, value: 3 }],
          sources: storage.sources,
        },
        'la-boca',
        '2022-11-17',
      ),
    /Ambiguous/,
  );
});

test('the future panel explains monthly age and shows the cited input in both languages', async (t) => {
  const dom = new JSDOM('<button data-topic="future"></button><div id="context"></div>', {
    url: 'https://example.com/?topic=future',
  });
  t.after(() => dom.window.close());
  for (const key of ['document', 'location']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
    t.after(() => (previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]));
  }
  let spanish = false;
  const context = createContext({
    t: (en, es) => (spanish ? es : en),
    number: String,
    date: String,
    storage,
    sar: { observations: [] },
  });
  const box = document.querySelector('#context');
  for (const language of [false, true]) {
    spanish = language;
    context.render({ date: '2022-11-17' }, { id: 'la-boca', name: 'La Boca' });
    await Promise.resolve();
    assert.match(box.textContent, spanish ? /al menos 78 días/ : /At least 78 days/);
    assert.match(box.textContent, /2022-08 · 2\.4 hm³/);
    assert.equal(box.querySelector('output').textContent, '2.4 hm³ · 2022-12-17');
    assert.equal(box.querySelector('a').href, scenario('2022-11-17').source.url);
  }
});
