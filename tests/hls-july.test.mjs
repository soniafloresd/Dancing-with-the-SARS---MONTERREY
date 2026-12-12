import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';

const read = (path) => readFile(new URL('../' + path, import.meta.url));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const check = JSON.parse(await read('public/data/nasa/hls-july.json'));

test('July diagnostic matches the published HLS granule, replayed radar and executable', async () => {
  const cmr = JSON.parse(await read('public/data/nasa/la-boca-2022.json'));
  const entry = cmr['2022-07-20'].entries.find((row) => row.id === check.granuleId);
  assert.equal(check.productId, entry.title);
  assert.equal(Date.parse(check.acquiredAt), Date.parse(entry.time_start));
  const replay = JSON.parse(await read('public/data/diagnostics/la-boca-2022.json'));
  const july = replay.observations.find((row) => row.id === 'la-boca-s1-2022-07-20');
  assert.equal(check.radarDate, july.date);
  assert.equal(check.radarMask.sha256, hash(await read('public' + july.mask.url)));
  assert.equal(
    check.codeSha256,
    hash((await read('processing/replay/hls_july.py')).toString().replaceAll('\r\n', '\n')),
  );
  assert.deepEqual(Object.keys(check.bands), ['B03', 'B05', 'Fmask']);
  for (const asset of Object.values(check.bands)) {
    assert.equal(new URL(asset.url).search, '');
    assert.match(asset.windowSha256, /^[a-f0-9]{64}$/);
  }
  assert.ok(Math.abs(check.offsetHours * 3600000 - (Date.parse(entry.time_start) - Date.parse(july.date))) < 1);
});

test('July overlap metrics and NDWI sensitivity refer to the same valid 30 m cells', () => {
  assert.equal(check.spacingMeters, 30);
  assert.equal(check.referenceIsGroundTruth, false);
  assert.equal(check.usableFraction, check.usableCells / check.eligibleCells);
  const experiments = [check.sensitivity['-0.1'], check.metrics, check.sensitivity['0.1']];
  let candidates = check.usableCells;
  for (const { tp, fp, fn, tn, iou, precision, recall, f1 } of experiments) {
    assert.equal(tp + fp + fn + tn, check.usableCells);
    assert.equal(iou, tp / (tp + fp + fn));
    assert.equal(precision, tp / (tp + fp));
    assert.equal(recall, tp / (tp + fn));
    assert.equal(f1, (2 * tp) / (2 * tp + fp + fn));
    assert.ok(tp + fn <= candidates);
    candidates = tp + fn;
  }
});
