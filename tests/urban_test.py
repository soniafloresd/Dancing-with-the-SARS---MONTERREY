"""Run: .venv/Scripts/python tests/urban_test.py"""
import hashlib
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
    def test_extended_cuchillo_context_covers_real_sar_without_changing_scene(self):
        public = ROOT / "public"
        metadata_path = public / "data/context/satellite-el-cuchillo-extended-metadata.json"
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        original_path = public / metadata["originalMetadata"].lstrip("/")
        original = json.loads(original_path.read_text(encoding="utf-8"))
        self.assertEqual(hashlib.sha256(original_path.read_bytes()).hexdigest(), metadata["originalMetadataSha256"])
        for key in ["stacId", "acquiredAt", "assetUrl", "sclUrl", "native"]:
            self.assertEqual(metadata[key], original[key], f"Extended context must retain original {key}")
        self.assertEqual(metadata["stacId"], "S2C_T14RMP_20260920T171743_L2A")
        self.assertEqual(metadata["acquiredAt"], "2026-09-20T17:26:43.151000Z")
        output = metadata["output"]
        self.assertEqual(output["crs"], "EPSG:4326")
        self.assertTrue(output["northUp"])
        (south, west), (north, east) = output["bounds"]
        sar = json.loads((public / "data/sar/index.json").read_text(encoding="utf-8"))
        records = [row for row in sar["observations"] if row["areaId"] == "el-cuchillo"]
        self.assertGreater(len(records), 0)
        for row in records:
            (s, w), (n, e) = row["assets"]["bounds"]
            with self.subTest(acquiredAt=row["date"]):
                self.assertLessEqual(south, s)
                self.assertLessEqual(west, w)
                self.assertGreaterEqual(north, n)
                self.assertGreaterEqual(east, e)
        image_path = public / "data/context/satellite-el-cuchillo-extended.webp"
        self.assertEqual(hashlib.sha256(image_path.read_bytes()).hexdigest(), output["sha256"])
        self.assertEqual(image_path.stat().st_size, output["bytes"])
        self.assertLess(output["bytes"], 1_000_000)
        with Image.open(image_path) as image:
            self.assertEqual(image.mode, "RGBA")
            self.assertEqual(image.size, (output["width"], output["height"]))
            self.assertEqual(image.size, (951, 1200))
            valid_fraction = float((np.asarray(image.getchannel("A")) > 0).mean())
            self.assertAlmostEqual(valid_fraction, metadata["validFraction"])
        self.assertGreaterEqual(metadata["validFraction"], .98)
        self.assertGreaterEqual(metadata["clearFraction"], .90)
        original_image = public / "data/urban/satellite-el-cuchillo.webp"
        self.assertEqual(hashlib.sha256(original_image.read_bytes()).hexdigest(),
                         "bb00b9b65e31c7bda173cfb76ab8cc161bfa1ecc400c1e515d720cb379418ede")
        for filename in ["index.json", "satellite.json"]:
            dataset = json.loads((public / "data/urban" / filename).read_text(encoding="utf-8"))
            layer = next(row for row in dataset["layers"] if row["id"] == "satellite-el-cuchillo")
            self.assertEqual(layer["date"], metadata["acquiredAt"])
            self.assertEqual(layer["bounds"], output["bounds"])
            self.assertEqual(layer["url"], "/data/context/satellite-el-cuchillo-extended.webp")
            self.assertEqual(layer["metadata"], "/data/context/satellite-el-cuchillo-extended-metadata.json")

    def test_ghsl_epochs_keep_comparable_boundary_units_and_year_precision(self):
        directory = ROOT / "public" / "data" / "urban"
        path = directory / "ghsl.json"
        if not path.exists():
            self.skipTest("Real GHSL artifacts not yet prepared")
        dataset = json.loads(path.read_text(encoding="utf-8"))
        observations = dataset["observations"]
        expected_years = [str(year) for year in range(1975, 2021, 5)]
        years = [row["date"] for row in observations]
        self.assertGreater(len(years), 2, "The historical extension must contain real intermediate epochs")
        self.assertEqual(years, sorted(set(years)))
        self.assertTrue(set(years).issubset(expected_years))
        self.assertTrue({"1975", "2020"}.issubset(years), "The original endpoint epochs must remain available")
        self.assertEqual([row["date"] for row in dataset["layers"]], years)
        self.assertEqual(dataset["expectedEpochs"], expected_years)
        self.assertEqual(dataset["missingEpochs"], [year for year in expected_years if year not in years])
        if dataset["missingEpochs"]:
            self.assertEqual(dataset["status"], "partial")
            self.assertTrue(any("Serie GHSL incompleta:" in warning for warning in dataset["warnings"]))
        sources = {source["id"]: source for source in dataset["sources"]}
        selected_counts = set()
        for observation, layer in zip(observations, dataset["layers"]):
            year = observation["date"]
            self.assertEqual(observation["unit"], "km2")
            self.assertEqual(observation["quality"], "estimated")
            self.assertEqual(observation["granularity"], "year")
            self.assertEqual(observation["periodStart"], f"{year}-01-01")
            self.assertEqual(observation["periodEnd"], f"{year}-12-31")
            self.assertEqual(layer["granularity"], "year")
            self.assertEqual(layer["role"], "built_up_surface")
            self.assertEqual(layer["bounds"], [[25.5, -100.6], [26.0, -100.0]])
            self.assertEqual(observation["coverageFraction"], 1.0)
            self.assertEqual(sources[observation["sourceId"]]["resolutionMeters"], 100)
            meta = json.loads((ROOT / "public" / observation["assets"]["metadata"].lstrip("/")).read_text(encoding="utf-8"))
            selected_counts.add(meta["selectedCellCount"])
            self.assertGreaterEqual(observation["value"], 0)
            self.assertLessEqual(observation["value"], meta["selectedGridAreaKm2"])
            self.assertAlmostEqual(observation["value"], meta["builtUpAreaKm2"])
        self.assertEqual(len(selected_counts), 1, "Each epoch must use the same raster-centre selection")

    def test_access_check_does_not_publish_dynamic_world_measurements(self):
        path = ROOT / "public" / "data" / "urban" / "dynamic-world-access.json"
        if not path.exists():
            self.skipTest("Dynamic World access check has not been run")
        report = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(report["kind"], "access_verification")
        self.assertEqual(report["observations"], [])
        self.assertEqual(report["layers"], [])
        self.assertTrue(all(check["authenticationSent"] is False for check in report["checks"]))
        index = json.loads((path.parent / "index.json").read_text(encoding="utf-8"))
        if any(check.get("httpStatus") == 401 for check in report["checks"]):
            self.assertTrue(any("Dynamic World" in warning and "401" in warning for warning in index["warnings"]))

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
