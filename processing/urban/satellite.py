"""Prepare small dated Sentinel-2 true-colour context images from public COGs."""
import json
import math
import hashlib

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT

from config import AREAS, CACHE, OUTPUT, STAC_URL
from common import download, envelope, get_json, leaflet_bounds, now, write_json, merge_index


def dimensions(bbox, maximum=1200):
    west, south, east, north = bbox
    aspect = (east - west) * math.cos(math.radians((north + south) / 2)) / (north - south)
    return (maximum, max(1, round(maximum / aspect))) if aspect >= 1 else (max(1, round(maximum * aspect)), maximum)


def read_crop(url, bbox, width, height, bands=None, categorical=False):
    transform = from_bounds(*bbox, width, height)
    # Small categorical files are faster to read locally than many remote blocks.
    # Existing cached RGB COGs also serve as a reliable network fallback.
    source_path = url
    if url.startswith("https://"):
        cache_name = "cog-" + hashlib.sha256(url.encode()).hexdigest()[:16] + ".tif"
        if categorical:
            source_path = str(download(url, cache_name)[0])
        elif (CACHE / cache_name).exists():
            source_path = str(CACHE / cache_name)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="3",
                      GDAL_HTTP_RETRY_DELAY="1", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",
                      GDAL_HTTP_MULTIRANGE="SERIAL", GDAL_HTTP_TIMEOUT="45", GDAL_HTTP_CONNECTTIMEOUT="15", VSI_CACHE="TRUE"):
        with rasterio.open(source_path) as source:
            with WarpedVRT(source, crs="EPSG:4326", transform=transform, width=width, height=height,
                           resampling=Resampling.nearest if categorical else Resampling.bilinear) as vrt:
                values = vrt.read(indexes=bands, masked=True)
            native = {"crs": str(source.crs), "transform": list(source.transform),
                      "resolution": list(source.res), "sourceDimensions": [source.width, source.height]}
    return values, native


def discover(bbox, since, until):
    params = {"collections": "sentinel-2-c1-l2a", "bbox": ",".join(map(str, bbox)),
              "datetime": f"{since}T00:00:00Z/{until}T23:59:59Z", "limit": 100,
              "query": json.dumps({"eo:cloud_cover": {"lt": 20}})}
    data = get_json(STAC_URL, params)
    candidates = [item for item in data.get("features", []) if item.get("assets", {}).get("visual", {}).get("href", "").startswith("https://")]
    candidates.sort(key=lambda item: item["properties"]["datetime"], reverse=True)
    return candidates, params


def build_satellite(since="2026-08-01", until="2026-11-15", area_ids=None):
    existing = OUTPUT / "satellite.json"
    result = json.loads(existing.read_text(encoding="utf-8")) if existing.exists() else envelope()
    result["generatedAt"] = now()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    for area_id, area in AREAS.items():
        if area_ids and area_id not in area_ids:
            continue
        bbox = area["bbox"]
        width, height = dimensions(bbox)
        candidates, query = discover(bbox, since, until)
        write_json(CACHE / f"sentinel2-{area_id}-discovery.json", {"retrievedAt": now(), "query": query, "features": candidates})
        selected = None
        failures = []
        for item in candidates[:12]:
            try:
                print(f"Satellite {area_id}: inspect {item['id']}", flush=True)
                visual_url = item["assets"]["visual"]["href"]
                # Reject clearly unsuitable scenes cheaply with the small SCL crop first.
                scl_asset = item["assets"].get("scl") or item["assets"].get("SCL")
                if not scl_asset:
                    raise ValueError("Scene classification asset absent")
                scl, _ = read_crop(scl_asset["href"], bbox, width, height, 1, categorical=True)
                valid_scl = ~np.ma.getmaskarray(scl)
                clear = valid_scl & np.isin(scl.filled(0), [2, 4, 5, 6, 7])
                clear_fraction = float(clear.mean())
                if clear_fraction < 0.90:
                    failures.append({"id": item["id"], "reason": "clear fraction below 0.90", "clearFraction": clear_fraction})
                    continue
                image, native = read_crop(visual_url, bbox, width, height, [1, 2, 3])
                valid = ~np.any(np.ma.getmaskarray(image), axis=0)
                if valid.mean() < 0.98:
                    failures.append({"id": item["id"], "reason": "image coverage below 0.98", "validFraction": float(valid.mean())})
                    continue
                alpha = np.where(valid, 255, 0).astype("uint8")
                rgba = np.dstack([np.moveaxis(image.filled(0), 0, -1).astype("uint8"), alpha])
                filename = f"satellite-{area_id}.webp"
                destination = OUTPUT / filename
                Image.fromarray(rgba).save(destination, "WEBP", quality=82, method=6)
                date = item["properties"]["datetime"]
                source_id = f"s2-context-{area_id}-{date[:10]}"
                metadata = {"areaId": area_id, "area": area, "stacId": item["id"], "query": query,
                            "acquiredAt": date, "retrievedAt": now(), "assetUrl": visual_url,
                            "sclUrl": scl_asset["href"], "sceneCloudPercent": item["properties"].get("eo:cloud_cover"),
                            "clearFraction": clear_fraction, "validFraction": float(valid.mean()),
                            "native": native, "output": {"crs": "EPSG:4326", "northUp": True,
                            "transform": list(from_bounds(*bbox, width, height)), "width": width, "height": height,
                            "bounds": leaflet_bounds(bbox), "bytes": destination.stat().st_size},
                            "method": "WarpedVRT bilinear true-colour resampling; SCL nearest neighbour; native image mask controls alpha. Context only, no water classification.",
                            "rejectedCandidates": failures}
                write_json(OUTPUT / f"satellite-{area_id}-metadata.json", metadata)
                prior_source_ids = {layer["sourceId"] for layer in result["layers"] if layer.get("areaId") == area_id}
                result["layers"] = [layer for layer in result["layers"] if layer.get("areaId") != area_id]
                result["sources"] = [source for source in result["sources"] if source["id"] not in prior_source_ids]
                result["sources"].append({"id": source_id, "title": f"Sentinel-2 RGB · {area['name']} · {date[:10]}",
                    "provider": "Copernicus / ESA; COG delivery Element 84", "url": f"https://earth-search.aws.element84.com/v1/collections/sentinel-2-c1-l2a/items/{item['id']}",
                    "retrievedAt": metadata["retrievedAt"], "license": f"Copernicus Sentinel Data Legal Notice; Contains modified Copernicus Sentinel data {date[:4]}",
                    "version": "sentinel-2-c1-l2a", "sensor": "Sentinel-2 MSI", "spatialCoverage": area,
                    "temporalResolution": "single dated acquisition", "units": "RGB display intensity", "resolutionMeters": 10,
                    "method": metadata["method"]})
                result["layers"].append({"id": f"satellite-{area_id}", "areaId": area_id, "role": "satellite_context",
                    "title": f"Satélite · {area['name']} · {date[:10]}", "kind": "image", "date": date,
                    "sourceId": source_id, "url": f"/data/urban/{filename}", "bounds": leaflet_bounds(bbox),
                    "metadata": f"/data/urban/satellite-{area_id}-metadata.json", "units": "RGB", "quality": "processed_unvalidated",
                    "warnings": ["Imagen óptica de contexto con fecha propia; no representa la fecha seleccionada del radar ni una medición de agua."]})
                selected = item["id"]
                print(f"Satellite ready: {area_id}, {date}, {destination.stat().st_size} bytes, clear={clear_fraction:.3f}", flush=True)
                break
            except Exception as error:
                failures.append({"id": item["id"], "reason": str(error)})
                print(f"Satellite candidate failed: {error}", flush=True)
        if not selected:
            result["status"] = "partial"
            result["warnings"].append(f"{area_id}: no clear complete satellite context passed; no substitute image invented.")
            write_json(OUTPUT / f"satellite-{area_id}-failure.json", {"query": query, "failures": failures})
        # Publish completed AOIs incrementally for the map integrator.
        result["status"] = "ready" if {layer.get("areaId") for layer in result["layers"]} >= set(AREAS) else "partial"
        write_json(OUTPUT / "satellite.json", result)
        merge_index()
    return result
