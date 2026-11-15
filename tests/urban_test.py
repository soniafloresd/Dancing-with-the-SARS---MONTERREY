"""Run: .venv/Scripts/python tests/urban_test.py"""
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "processing" / "urban"))

import numpy as np
from PIL import Image
from ghsl import summarize_built, build_ghsl
from denue import is_manufacturing, inside_bbox, build_denue
from common import leaflet_bounds
from satellite import dimensions


class UrbanScienceTests(unittest.TestCase):
    def test_ghsl_already_contains_square_metres(self):
        data = np.array([[10000, 5000], [65535, 3000]], dtype="uint16")
        inside = np.array([[True, True], [True, False]])
        value, coverage, valid = summarize_built(data, inside, 65535)
        self.assertAlmostEqual(value, 0.015)
        self.assertAlmostEqual(coverage, 2 / 3)
        self.assertEqual(valid.sum(), 2)

    def test_no_data_does_not_become_zero_urban_area(self):
        value, coverage, _ = summarize_built(np.array([[65535]]), np.array([[True]]), 65535)
        self.assertIsNone(value)
        self.assertEqual(coverage, 0)

    def test_projected_epochs_are_rejected(self):
        with self.assertRaises(ValueError):
            build_ghsl((2025,))

    def test_only_manufacturing_sectors_are_included(self):
        for code in ["311111", "321999", "339999"]:
            self.assertTrue(is_manufacturing(code))
        for code in ["221110", "431110", "211110", ""]:
            self.assertFalse(is_manufacturing(code))

    def test_denue_is_blocked_before_network_or_publication_without_verified_edition(self):
        with patch("denue.download") as download, patch("denue.write_json") as write_json, patch("denue.merge_index") as merge_index:
            with self.assertRaisesRegex(RuntimeError, "verified edition manifest"):
                build_denue()
            download.assert_not_called()
            write_json.assert_not_called()
            merge_index.assert_not_called()

    def test_bbox_order_is_not_leaflet_order(self):
        box = [-100.6, 25.5, -100.0, 26.0]
        self.assertTrue(inside_bbox(-100.3, 25.7, box))
        self.assertFalse(inside_bbox(25.7, -100.3, box))
        self.assertEqual(leaflet_bounds(box), [[25.5, -100.6], [26.0, -100.0]])

    def test_display_images_are_bounded(self):
        for bbox in [[-100.6, 25.5, -100, 26], [-100.18, 25.39, -100.11, 25.46]]:
            width, height = dimensions(bbox)
            self.assertLessEqual(max(width, height), 1200)
            self.assertGreater(min(width, height), 0)


class RealArtifactTests(unittest.TestCase):
    def test_existing_manifest_references_and_image_alignment(self):
        path = ROOT / "public" / "data" / "urban" / "index.json"
        if not path.exists():
            self.skipTest("Real artifacts not yet prepared")
        index = json.loads(path.read_text(encoding="utf-8"))
        source_ids = {source["id"] for source in index["sources"]}
        for layer in index["layers"]:
            self.assertIn(layer["sourceId"], source_ids)
            target = ROOT / "public" / layer["url"].lstrip("/")
            self.assertTrue(target.exists(), layer["url"])
            if layer["kind"] == "image":
                self.assertLess(target.stat().st_size, 1024 * 1024, layer["id"])
                with Image.open(target) as image:
                    self.assertIn(image.mode, ["RGB", "RGBA"])
                metadata_name = layer.get("metadata")
                if not metadata_name and layer["id"].startswith("ghsl"):
                    metadata_name = layer["url"].replace(".webp", "-metadata.json")
                if metadata_name:
                    meta = json.loads((ROOT / "public" / metadata_name.lstrip("/")).read_text(encoding="utf-8"))
                    output = meta["output"]
                    self.assertEqual(output["crs"], "EPSG:4326")
                    self.assertTrue(output["northUp"])
                    transform = output["transform"]
                    south, west = layer["bounds"][0]
                    north, east = layer["bounds"][1]
                    self.assertGreater(transform[0], 0)
                    self.assertLess(transform[4], 0)
                    self.assertAlmostEqual(transform[2], west)
                    self.assertAlmostEqual(transform[5], north)
                    self.assertAlmostEqual(transform[2] + output["width"] * transform[0], east)
                    self.assertAlmostEqual(transform[5] + output["height"] * transform[4], south)


if __name__ == "__main__":
    unittest.main()
