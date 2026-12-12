"""Offline audit of actual published rasters, provenance and numerical checks."""
import hashlib
import json
from pathlib import Path
import unittest

import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.transform import Affine
from rasterio.warp import transform_geom

from processing.replay import la_boca as replay

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
SAR = PUBLIC / 'data/sar'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


REPORT = read(PUBLIC / 'data/diagnostics/la-boca-2022.json')
OBS = REPORT['observations']


class ReplayAudit(unittest.TestCase):
    def test_hashes_and_scene_identity(self):
        for filename, key in [('processing/replay/la_boca.py', 'replaySha256'),
                              ('processing/sar/water.py', 'classifierSha256')]:
            source = (ROOT / filename).read_text(encoding='utf-8').encode()
            self.assertEqual(hashlib.sha256(source).hexdigest(), REPORT[key])
        self.assertEqual(hashlib.sha256((SAR / 'aoi/la-boca.geojson').read_bytes()).hexdigest(),
                         REPORT['aoiSha256'])
        self.assertEqual(REPORT['quality'], 'processed_unvalidated')
        self.assertEqual([r['date'][:10] for r in OBS], ['2022-01-09', '2022-07-20', '2022-11-17'])
        for row in OBS:
            meta = read(SAR / row['id'] / 'metadata.json')
            self.assertEqual(row['date'], meta['sourceProperties']['datetime'])
            self.assertEqual(row['sourceUrl'], meta['sourceItemUrl'])
            self.assertEqual(row['thresholdDb'], meta['algorithm']['thresholdDb'])
            self.assertEqual(row['areaKm2'], meta['waterAreaKm2'])
            self.assertRegex(row['vvWindowSha256'], r'^[0-9a-f]{64}$')
            self.assertNotIn('sig=', json.dumps(row))

    def test_mask_cells_and_exclusions_in_projected_coordinates(self):
        geometry = read(SAR / 'aoi/la-boca.geojson')['features'][0]['geometry']
        aoi = transform_geom('EPSG:4326', 'EPSG:32614', geometry)
        for row in OBS:
            meta = read(SAR / row['id'] / 'metadata.json')
            path = PUBLIC / row['mask']['url'].lstrip('/')
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), row['mask']['sha256'])
            with rasterio.open(path) as src:
                self.assertEqual(src.crs.to_epsg(), 32614)
                self.assertEqual(src.transform, Affine(*meta['spatial']['transform']))
                self.assertEqual(list(src.shape), meta['spatial']['shape'])
                self.assertEqual(src.count, 1)
                self.assertEqual(src.nodata, 255)
                self.assertEqual(src.tags()['product'], meta['sourceProductId'])
                mask = src.read(1)
                self.assertEqual(set(np.unique(mask)), {0, 1, 255})
                inside = geometry_mask([aoi], src.shape, src.transform, invert=True)
                self.assertTrue(np.array_equal(mask != 255, inside))
                self.assertEqual(int(inside.sum()), row['validPixels'])
                self.assertEqual(int((mask == 1).sum()), row['retainedPixels'])
                self.assertEqual(row['areaKm2'], replay.area_km2(mask == 1, src.transform))
                self.assertTrue(np.array_equal(mask == 1, replay.dominant(mask == 1)))

    def test_metrics_timing_and_optical_exclusions(self):
        for row in OBS:
            archive, extra = row['agreement'], row['opticalCheck']
            self.assertFalse(archive['heldOut'])
            self.assertFalse(archive['referenceIsGroundTruth'])
            self.assertFalse(extra['referenceIsGroundTruth'])
            self.assertEqual(extra['status'], 'comparable')
            self.assertNotEqual(archive['date'], extra['date'])
            self.assertTrue(extra['id'].startswith('S2A_'))
            self.assertLessEqual(abs(extra['offsetHours']), 168)
            self.assertGreaterEqual(extra['usableFraction'], .90)
            for source in [archive, extra]:
                self.assertEqual(replay.offset_hours(row['date'], source['date']), source['offsetHours'])
            for scores in [archive, archive['rerasterized'], extra]:
                tp, fp, fn = scores['tp'], scores['fp'], scores['fn']
                self.assertAlmostEqual(scores['precision'], tp / (tp + fp))
                self.assertAlmostEqual(scores['recall'], tp / (tp + fn))
                self.assertAlmostEqual(scores['f1'], 2 * tp / (2 * tp + fp + fn))
                self.assertAlmostEqual(scores['iou'], tp / (tp + fp + fn))
            valid = sum(extra[key] for key in ['tp', 'fp', 'fn', 'tn'])
            self.assertEqual(valid, round(extra['usableFraction'] * row['validPixels']))
        excluded, chosen = OBS[-1]['opticalCheck']['attempts']
        self.assertLess(abs(excluded['offsetHours']), abs(chosen['offsetHours']))
        self.assertLess(excluded['clearFraction'], .9)
        self.assertEqual(OBS[-1]['opticalCheck']['id'], chosen['id'])

    def test_threshold_and_filter_sensitivity(self):
        jan, jul, nov = OBS
        self.assertEqual(jul['sensitivity']['minus1DbKm2'], .6375)
        self.assertEqual(jul['sensitivity']['plus1DbKm2'], 1.7135)
        for row in OBS:
            values = row['sensitivity']
            self.assertLessEqual(values['minus1DbKm2'], row['areaKm2'])
            self.assertGreaterEqual(values['plus1DbKm2'], row['areaKm2'])
            meta = read(SAR / row['id'] / 'metadata.json')
            self.assertEqual(values['allPoolsKm2'],
                             meta['algorithm']['candidatePixelCountBeforeSpatialFilter'] / 10000)
        for variant in jul['sensitivity']:
            self.assertLess(jul['sensitivity'][variant], jan['sensitivity'][variant])
            self.assertLess(jan['sensitivity'][variant], nov['sensitivity'][variant])
