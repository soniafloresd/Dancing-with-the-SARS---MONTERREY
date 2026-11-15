import sys
from pathlib import Path
import unittest
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'processing/sar'))
from validate_optical import metrics


class OpticalTests(unittest.TestCase):
    def test_cloud_exclusion_does_not_count_as_true_negative(self):
        candidate = np.array([[True, True], [False, False]])
        reference = np.array([[True, False], [True, False]])
        eligible = np.array([[True, True], [True, False]])
        result = metrics(candidate, reference, eligible)
        self.assertEqual(result['truePositivePixels'], 1)
        self.assertEqual(result['falsePositivePixels'], 1)
        self.assertEqual(result['falseNegativePixels'], 1)
        self.assertEqual(result['trueNegativePixels'], 0)
        self.assertAlmostEqual(result['iou'], 1 / 3)
        self.assertAlmostEqual(result['candidateWaterAreaOnClearPixelsKm2'], .0008)

    def test_no_eligible_water_does_not_invent_perfect_accuracy(self):
        empty = np.zeros((2, 2), dtype=bool)
        result = metrics(empty, empty, empty)
        self.assertIsNone(result['iou'])
        self.assertIsNone(result['waterPrecision'])
        self.assertIsNone(result['waterRecall'])


if __name__ == '__main__':
    unittest.main()
