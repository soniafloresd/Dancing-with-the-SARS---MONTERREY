import importlib.util
from pathlib import Path
import unittest
import numpy as np
from affine import Affine

spec = importlib.util.spec_from_file_location('water', Path(__file__).resolve().parents[1] / 'processing/sar/water.py')
water = importlib.util.module_from_spec(spec)
spec.loader.exec_module(water)


class WaterTests(unittest.TestCase):
    def test_power_conversion_excludes_invalid_and_uses_ten_log(self):
        db, valid = water.power_to_db(np.array([[1, .01, 0, -32768, np.nan, np.inf]]))
        np.testing.assert_array_equal(valid, [[True, True, False, False, False, False]])
        np.testing.assert_allclose(db[valid], [0, -20], atol=1e-5)
        self.assertTrue(np.isnan(db[~valid]).all())

    def test_area_uses_projected_pixel_area(self):
        self.assertAlmostEqual(water.area_km2(np.ones((10, 10), bool), Affine(10, 0, 0, 0, -10, 0)), .01)

    def test_no_data_does_not_create_zero_area_observation(self):
        mask, valid, db, details = water.classify_water(np.zeros((30, 30)), np.ones((30, 30), bool))
        self.assertTrue(details['failed'])
        self.assertFalse(mask.any())
        self.assertFalse(valid.any())

    def test_classifier_separates_known_power_regions_without_filling_nodata(self):
        rng = np.random.default_rng(42)
        db = rng.normal(-9, .5, (100, 100))
        db[20:80, 20:80] = rng.normal(-23, .5, (60, 60))
        power = 10 ** (db / 10)
        power[45:55, 45:55] = -32768
        mask, valid, _, details = water.classify_water(power, np.ones((100, 100), bool))
        self.assertFalse(details['failed'])
        self.assertGreater(mask[25:40, 25:40].mean(), .99)
        self.assertFalse(mask[45:55, 45:55].any())
        self.assertFalse(mask[:10].any())

    def test_dominant_pool_filter_records_omitted_disconnected_candidates(self):
        rng = np.random.default_rng(4)
        db = rng.normal(-9, .3, (100, 100))
        db[20:80, 20:70] = rng.normal(-23, .3, (60, 50))
        db[5:15, 80:95] = -23
        mask, _, _, details = water.classify_water(10 ** (db / 10), np.ones((100, 100), bool))
        self.assertTrue(mask[30:60, 30:60].all())
        self.assertFalse(mask[5:15, 80:95].any())
        self.assertGreater(details['omittedDisconnectedCandidatePixels'], 0)


if __name__ == '__main__':
    unittest.main()
