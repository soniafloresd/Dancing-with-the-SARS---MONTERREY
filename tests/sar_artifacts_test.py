"""Check published artifact contracts and scientific null/units guarantees."""
import json
from pathlib import Path
import unittest
from urllib.parse import urlparse, parse_qs

ROOT = Path(__file__).resolve().parents[1]


class ArtifactTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = json.loads((ROOT / 'public/data/sar/index.json').read_text(encoding='utf-8'))

    def test_source_join_and_unsigned_source_urls(self):
        sources = {source['id']: source for source in self.index['sources']}
        self.assertEqual(len(sources), len(self.index['sources']))
        for observation in self.index['observations']:
            self.assertIn(observation['sourceId'], sources)
            self.assertEqual(observation['unit'], 'km2')
        for source in sources.values():
            query = parse_qs(urlparse(source['url']).query)
            self.assertFalse(set(query) & {'sig', 'token', 'access_token', 'X-Amz-Signature'})

    def test_failed_quality_has_no_numeric_measurement(self):
        for observation in self.index['observations']:
            if observation['quality'] in ('failed_quality', 'unavailable'):
                self.assertIsNone(observation['value'])
            else:
                self.assertGreaterEqual(observation['value'], 0)
                self.assertGreaterEqual(observation['coverageFraction'], .95)

    def test_assets_exist_with_traceable_acquisition_and_metric_grid(self):
        for observation in self.index['observations']:
            for name in ['maskGeojson', 'radarImage', 'metadata']:
                url = observation['assets'][name]
                self.assertTrue(url.startswith('/data/sar/'))
                file = (ROOT / 'public' / url.lstrip('/')).resolve()
                self.assertTrue(file.is_relative_to((ROOT / 'public/data/sar').resolve()))
                self.assertGreater(file.stat().st_size, 0)
            metadata = json.loads((ROOT / 'public' / observation['assets']['metadata'].lstrip('/')).read_text(encoding='utf-8'))
            self.assertEqual(metadata['sourceProperties']['datetime'], observation['date'])
            self.assertEqual(metadata['spatial']['crs'], 'EPSG:32614')
            self.assertEqual(metadata['spatial']['displayCrs'], 'EPSG:4326')
            self.assertEqual(metadata['spatial']['displayBounds'], observation['assets']['bounds'])
            self.assertEqual(metadata['sourceUnits'], 'linear')
            for url in metadata['unsignedAssetUrls'].values():
                self.assertFalse(urlparse(url).query)
            self.assertNotEqual(metadata['spatial']['nativeResolutionMeters'], [10, 10])


if __name__ == '__main__':
    unittest.main()
