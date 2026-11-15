"""GHSL urban estimates in one fixed rectangle, without Earth Engine access."""
from zipfile import ZipFile
import math

import numpy as np
import rasterio
from PIL import Image
from rasterio.features import geometry_mask
from rasterio.transform import from_bounds
from rasterio.warp import reproject, transform, Resampling
from rasterio.windows import from_bounds as window_from_bounds
from rasterio.windows import Window

from config import AREAS, OUTPUT, ghsl_url
from common import download, envelope, leaflet_bounds, now, write_json, merge_index
from satellite import dimensions


def projected_boundary(bbox, crs):
    west, south, east, north = bbox
    # Densify curved transformed edges; a four-corner approximation changes the AOI.
    ring = []
    for a, b in [((west, south), (east, south)), ((east, south), (east, north)),
                 ((east, north), (west, north)), ((west, north), (west, south))]:
        ring.extend([(a[0] + (b[0] - a[0]) * t / 32, a[1] + (b[1] - a[1]) * t / 32) for t in range(32)])
    ring.append(ring[0])
    xs, ys = transform("EPSG:4326", crs, [p[0] for p in ring], [p[1] for p in ring])
    return {"type": "Polygon", "coordinates": [list(zip(xs, ys))]}


def summarize_built(data, inside, nodata):
    valid = inside & np.isfinite(data) & (data != nodata) & (data >= 0) & (data <= 10000)
    if not np.any(valid):
        return None, 0.0, valid
    return float(data[valid].astype("float64").sum() / 1e6), float(valid.sum() / inside.sum()), valid


def record_epoch_coverage(result):
    expected = [str(year) for year in range(1975, 2021, 5)]
    available = {row["date"] for row in result["observations"] if row["variable"] == "built_up_area"}
    missing = [year for year in expected if year not in available]
    result["expectedEpochs"] = expected
    result["missingEpochs"] = missing
    result["status"] = "partial" if missing else "ready"
    result["warnings"] = [warning for warning in result.get("warnings", []) if not warning.startswith("Serie GHSL incompleta:")]
    if missing:
        result["warnings"].append("Serie GHSL incompleta: no se han preparado las épocas " + ", ".join(missing) + ". Solo se muestran archivos reales disponibles; no se interpolan las épocas faltantes.")
    return result


def build_ghsl(epochs=(1975, 2020)):
    if any(year not in range(1975, 2021, 5) for year in epochs):
        raise ValueError("Only historical five-year epochs 1975–2020 are allowed; 2025/2030 are projections.")
    existing = OUTPUT / "ghsl.json"
    if existing.exists():
        import json
        result = json.loads(existing.read_text(encoding="utf-8"))
        result["generatedAt"] = now()
    else:
        result = envelope()
    area = AREAS["monterrey"]
    bbox = area["bbox"]
    width, height = dimensions(bbox, 1000)
    out_transform = from_bounds(*bbox, width, height)
    for year in epochs:
        source_id = f"ghsl-r2023a-{year}"
        date = str(year)
        print(f"GHSL {year}: download and crop", flush=True)
        archive, provenance = download(ghsl_url(year), f"ghsl-{year}-R6_C9.zip")
        with ZipFile(archive) as zipped:
            names = [name for name in zipped.namelist() if name.lower().endswith(".tif")]
            if len(names) != 1:
                raise ValueError(f"Expected exactly one raster in {archive.name}")
        with rasterio.open(f"/vsizip/{archive.as_posix()}/{names[0]}") as source:
            polygon = projected_boundary(bbox, source.crs)
            coordinates = polygon["coordinates"][0]
            xs, ys = zip(*coordinates)
            floating = window_from_bounds(min(xs), min(ys), max(xs), max(ys), source.transform)
            col, row = math.floor(floating.col_off), math.floor(floating.row_off)
            window = Window(col, row, math.ceil(floating.col_off + floating.width) - col,
                            math.ceil(floating.row_off + floating.height) - row)
            data = source.read(1, window=window)
            local_transform = source.window_transform(window)
            inside = geometry_mask([polygon], data.shape, local_transform, invert=True, all_touched=False)
            nodata = source.nodata if source.nodata is not None else 65535
            value, coverage, valid = summarize_built(data, inside, nodata)
            display = np.full((height, width), -1, dtype="float32")
            clipped = np.where(valid, data.astype("float32"), -1)
            reproject(clipped, display, src_transform=local_transform, src_crs=source.crs,
                      dst_transform=out_transform, dst_crs="EPSG:4326", src_nodata=-1, dst_nodata=-1,
                      resampling=Resampling.nearest)
            native = {"crs": str(source.crs), "resolutionMeters": list(source.res), "nodata": nodata,
                      "sourceRaster": names[0], "pixelSelection": "cell centre in densified fixed rectangle"}
        valid_display = display >= 0
        fraction = np.clip(display / 10000, 0, 1)
        rgba = np.zeros((height, width, 4), dtype="uint8")
        rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2] = 50, 224, 166
        rgba[:, :, 3] = np.where(valid_display & (display > 0), np.clip(np.sqrt(fraction) * 230, 0, 230), 0).astype("uint8")
        filename = f"ghsl-built-{year}.webp"
        Image.fromarray(rgba).save(OUTPUT / filename, "WEBP", lossless=True, method=6)
        metadata = {"areaId": "monterrey", "area": area, "boundaryNote": "Fixed study rectangle; not an official metropolitan boundary.",
                    "epoch": year, "dateMeaning": "nominal GHSL epoch, not an individual satellite acquisition date",
                    "provenance": provenance, "native": native,
                    "method": "Sum built-up surface values (already m²) within a fixed centre-selected raster AOI, divided by 1e6. No extra pixel-area multiplication. Epochs are modelled estimates.",
                    "builtUpAreaKm2": value, "coverageFraction": coverage, "selectedCellCount": int(inside.sum()),
                    "validCellCount": int(valid.sum()), "selectedGridAreaKm2": float(inside.sum() * 10000 / 1e6),
                    "output": {"crs": "EPSG:4326", "northUp": True, "transform": list(out_transform), "width": width, "height": height,
                               "bounds": leaflet_bounds(bbox), "bytes": (OUTPUT / filename).stat().st_size}}
        write_json(OUTPUT / f"ghsl-built-{year}-metadata.json", metadata)
        source = {"id": source_id, "title": f"GHS-BUILT-S R2023A · {year}", "provider": "European Commission Joint Research Centre",
                  "url": ghsl_url(year), "retrievedAt": provenance["retrievedAt"], "license": "CC BY 4.0; © European Union; derived crop and aggregation by AQUA PULSE",
                  "version": "R2023A V1.0", "sensor": "Landsat and Sentinel-2 derived", "spatialCoverage": area,
                  "temporalResolution": "five-year modelled epoch", "units": "m² built-up surface per 100 m grid cell", "resolutionMeters": 100,
                  "method": metadata["method"], "citation": "Pesaresi & Politis (2023), doi:10.2905/9F06F36F-4B11-47EC-ABB0-4F8B7B1D72EA; Pesaresi et al. (2024), doi:10.1080/17538947.2024.2390454"}
        observation = {"id": f"built-up-monterrey-{year}", "areaId": "monterrey", "variable": "built_up_area", "date": date,
                       "granularity": "year", "periodStart": f"{year}-01-01", "periodEnd": f"{year}-12-31",
                       "value": value, "unit": "km2", "sourceId": source_id, "quality": "estimated", "coverageFraction": coverage,
                       "assets": {"image": f"/data/urban/{filename}", "bounds": leaflet_bounds(bbox), "metadata": f"/data/urban/ghsl-built-{year}-metadata.json"},
                       "flags": ["nominal_modelled_epoch", "fixed_rectangle_not_official_metro_boundary"]}
        layer = {"id": f"ghsl-built-{year}", "areaId": "monterrey", "role": "built_up_surface", "title": f"Superficie construida estimada · {year}", "kind": "image", "date": date,
                 "granularity": "year", "periodStart": f"{year}-01-01", "periodEnd": f"{year}-12-31",
                 "sourceId": source_id, "url": f"/data/urban/{filename}", "bounds": leaflet_bounds(bbox), "units": "m² built per 100 m cell", "quality": "estimated",
                 "legend": {"color": "#32e0a6", "label": "Más opaco = mayor fracción construida estimada", "range": [0, 10000]},
                 "warnings": ["Estimación GHSL; no mide consumo de agua ni identifica fábricas. Transparencia puede indicar cero construido o NoData: consulte cobertura."]}
        for field, entry in [("sources", source), ("observations", observation), ("layers", layer)]:
            result[field] = [old for old in result[field] if old["id"] != entry["id"]] + [entry]
        result["observations"].sort(key=lambda item: item["date"])
        result["layers"].sort(key=lambda item: item["date"])
        result["warnings"] = ["Todos los valores usan el mismo rectángulo de estudio; no son totales oficiales del Área Metropolitana de Monterrey.", "Los años GHSL son épocas nominales estimadas; no se incluyen proyecciones de 2025 o 2030."]
        record_epoch_coverage(result)
        write_json(OUTPUT / "ghsl.json", result)
        merge_index()
        print(f"GHSL ready {year}: {value:.3f} km², valid={coverage:.3f}", flush=True)
    return result
