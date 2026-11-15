import sys
from pathlib import Path
import unittest
import json
import hashlib
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'processing/sar'))
from check_nisar import collection_maturity


class NisarMaturityTests(unittest.TestCase):
    def test_maturity_comes_from_collection_not_pr_filename_token(self):
        self.assertEqual(collection_maturity('NISAR_L2_GCOV_V1'), 'validated')
        self.assertEqual(collection_maturity('NISAR_L2_GCOV_PROVISIONAL_V1'), 'provisional')
        self.assertEqual(collection_maturity('NISAR_L2_GCOV_BETA_V1'), 'beta')
        self.assertEqual(collection_maturity('unrecognized'), 'unknown')

    def test_browse_dates_come_from_actual_headers_and_catalog(self):
        root = Path(__file__).resolve().parents[1] / 'public'
        envelope = json.loads((root / 'data/sar/nisar-browse.json').read_text(encoding='utf-8'))
        self.assertEqual(envelope['observations'], [])
        self.assertEqual(len(envelope['layers']), 3)
        for layer in envelope['layers']:
            self.assertEqual(layer['quality'], 'visualization_only')
            self.assertNotIn('value', layer)
            metadata = json.loads((root / layer['metadata'].lstrip('/')).read_text(encoding='utf-8'))
            self.assertFalse(metadata['scientificBackscatterRead'])
            self.assertFalse(metadata['waterAreaDerived'])
            self.assertEqual(metadata['timeVerificationHeaders']['Layer-Time-Actual'][:10], layer['date'][:10])
            self.assertTrue(any(g['acquisitionStart'][:10] == layer['date'][:10] for g in metadata['catalogGranules']))
            self.assertTrue(all(collection_maturity(g['collectionShortName']) == 'validated' for g in metadata['catalogGranules']))
            image_file = root / layer['url'].lstrip('/')
            self.assertEqual(hashlib.sha256(image_file.read_bytes()).hexdigest(), metadata['sha256'])
            with Image.open(image_file) as image:
                self.assertEqual(image.format, 'PNG')
                self.assertEqual(image.size, (metadata['width'], metadata['height']))
                rgba = np.asarray(image.convert('RGBA'))
                self.assertAlmostEqual(float((rgba[:, :, 3] > 0).mean()), metadata['browseOpaqueFraction'])
                self.assertGreater(float(rgba[:, :, :3].std()), 1)


if __name__ == '__main__':
    unittest.main()
