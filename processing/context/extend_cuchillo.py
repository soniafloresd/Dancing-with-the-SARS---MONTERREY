"""Extend context from the existing dated Sentinel-2 scene; never edit SAR masks.

Run: .venv/Scripts/python.exe processing/context/extend_cuchillo.py
Writes new artifacts and a standalone layer/source descriptor. Shared manifests
are deliberately not edited, and the previous context image remains untouched.
"""
import hashlib
import json
import math
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "public/data/context"
BBOX = [-99.48, 25.47, -99.19, 25.80]


def crop(url, width, height, bands, categorical=False):
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="1",
                      GDAL_HTTP_RETRY_DELAY="1", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",
                      GDAL_HTTP_MULTIRANGE="SERIAL", GDAL_HTTP_TIMEOUT="30",
                      GDAL_HTTP_CONNECTTIMEOUT="10", VSI_CACHE="TRUE"):
        with rasterio.open(url) as source:
            with WarpedVRT(source, crs="EPSG:4326", transform=from_bounds(*BBOX, width, height),
                           width=width, height=height,
                           resampling=Resampling.nearest if categorical else Resampling.bilinear) as vrt:
                return vrt.read(indexes=bands, masked=True)


def main():
    prior_path = ROOT / "public/data/urban/satellite-el-cuchillo-metadata.json"
    prior = json.loads(prior_path.read_text(encoding="utf-8"))
    sar = json.loads((ROOT / "public/data/sar/index.json").read_text(encoding="utf-8"))
    for row in sar["observations"]:
        if row["areaId"] != "el-cuchillo":
            continue
        (s, w), (n, e) = row["assets"]["bounds"]
        assert BBOX[0] <= w < e <= BBOX[2] and BBOX[1] <= s < n <= BBOX[3], "Context must cover every real SAR crop"
    width = round(1200 * (BBOX[2] - BBOX[0]) * math.cos(math.radians((BBOX[1] + BBOX[3]) / 2)) / (BBOX[3] - BBOX[1]))
    height = 1200
    print(f"Reading existing scene {prior['stacId']} into {width}x{height}", flush=True)
    with ThreadPoolExecutor(max_workers=2) as executor:
        rgb_task = executor.submit(crop, prior["assetUrl"], width, height, [1, 2, 3])
        scl_task = executor.submit(crop, prior["sclUrl"], width, height, 1, True)
        rgb, scl = rgb_task.result(), scl_task.result()
    valid = ~np.any(np.ma.getmaskarray(rgb), axis=0)
    clear = ~np.ma.getmaskarray(scl) & np.isin(scl.filled(0), [2, 4, 5, 6, 7])
    assert valid.mean() >= .98, f"Insufficient source coverage: {valid.mean()}"
    assert clear.mean() >= .90, f"Insufficient clear coverage: {clear.mean()}"
    rgba = np.dstack([np.moveaxis(rgb.filled(0), 0, -1).astype('uint8'), np.where(valid, 255, 0).astype('uint8')])
    OUTPUT.mkdir(parents=True, exist_ok=True)
    image_path = OUTPUT / "satellite-el-cuchillo-extended.webp"
    Image.fromarray(rgba).save(image_path, "WEBP", quality=84, method=6)
    assert image_path.stat().st_size < 1_000_000
    retrieved = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
    bounds = [[BBOX[1], BBOX[0]], [BBOX[3], BBOX[2]]]
    metadata = {**prior, "retrievedAt": retrieved, "area": {"name": "Entorno ampliado de El Cuchillo", "bbox": BBOX},
                "originalMetadata": "/data/urban/satellite-el-cuchillo-metadata.json",
                "originalMetadataSha256": hashlib.sha256(prior_path.read_bytes()).hexdigest(),
                "change": "Expanded display crop from the same original scene; no SAR geometry or acquisition date modified.",
                "validFraction": float(valid.mean()), "clearFraction": float(clear.mean()),
                "output": {"crs": "EPSG:4326", "northUp": True, "transform": list(from_bounds(*BBOX, width, height)),
                           "width": width, "height": height, "bounds": bounds, "bytes": image_path.stat().st_size,
                           "sha256": hashlib.sha256(image_path.read_bytes()).hexdigest()}}
    (OUTPUT / "satellite-el-cuchillo-extended-metadata.json").write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
    satellite = json.loads((ROOT / "public/data/urban/satellite.json").read_text(encoding="utf-8"))
    layer = next(layer for layer in satellite["layers"] if layer["id"] == "satellite-el-cuchillo")
    source = next(source for source in satellite["sources"] if source["id"] == layer["sourceId"])
    descriptor = {"layer": {**layer, "url": "/data/context/satellite-el-cuchillo-extended.webp", "bounds": bounds,
                            "metadata": "/data/context/satellite-el-cuchillo-extended-metadata.json"},
                  "source": {**source, "spatialCoverage": metadata["area"], "retrievedAt": retrieved}}
    (OUTPUT / "satellite-el-cuchillo-extended.json").write_text(json.dumps(descriptor, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"bytes": image_path.stat().st_size, "clearFraction": float(clear.mean()), "validFraction": float(valid.mean()), "date": prior["acquiredAt"], "bounds": bounds}), flush=True)


if __name__ == "__main__":
    main()
