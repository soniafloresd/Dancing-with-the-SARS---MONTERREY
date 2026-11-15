"""DENUE manufacturing snapshot: distinct from land cover and water demand."""
import csv
import io
import json
import math
from collections import Counter, defaultdict
from zipfile import ZipFile

from pyproj import Transformer

from config import AREAS, DENUE_URL, OUTPUT
from common import download, envelope, now, write_json, merge_index


def is_manufacturing(code):
    return str(code).strip()[:2] in {"31", "32", "33"}


def inside_bbox(lon, lat, bbox):
    west, south, east, north = bbox
    return west <= lon <= east and south <= lat <= north


def build_denue():
    """Fail closed until an edition-to-archive binding has been verified."""
    raise RuntimeError(
        "DENUE processing is disabled for this MVP: the mutable download URL "
        "does not establish an inventory edition. A verified edition manifest "
        "with publication date, official release evidence and the exact archive "
        "SHA-256 is required before enabling processing. No DENUE data was "
        "downloaded or published."
    )


def _build_denue_unverified_legacy():
    """Preserved implementation only; do not call without a verified manifest gate.

    Its fixed May 2026 labels cannot identify a future mutable ZIP response.
    The public build_denue entry point intentionally never invokes this code.
    """
    archive, provenance = download(DENUE_URL, "denue_19_csv.zip")
    area = AREAS["monterrey"]
    points = []
    seen = set()
    counts = Counter()
    omitted = Counter()
    with ZipFile(archive) as zipped:
        candidates = [name for name in zipped.namelist() if name.lower().endswith(".csv") and "conjunto_de_datos" in name.lower()]
        if len(candidates) != 1:
            raise ValueError(f"Cannot unambiguously select DENUE records: {zipped.namelist()}")
        filename = candidates[0]
        raw = zipped.read(filename)
    try:
        text = raw.decode("utf-8-sig")
        encoding = "utf-8-sig"
    except UnicodeDecodeError:
        text = raw.decode("cp1252")
        encoding = "cp1252"
    rows = csv.DictReader(io.StringIO(text))
    columns = rows.fieldnames
    required = {"id", "codigo_act", "latitud", "longitud"}
    if not required.issubset(set(columns or [])):
        raise ValueError(f"DENUE expected fields missing: {columns}")
    for row in rows:
        counts["stateRows"] += 1
        if not is_manufacturing(row["codigo_act"]):
            continue
        counts["stateManufacturingRows"] += 1
        identifier = row["id"].strip()
        if identifier in seen:
            omitted["duplicateId"] += 1
            continue
        seen.add(identifier)
        try:
            lon, lat = float(row["longitud"]), float(row["latitud"])
            if not math.isfinite(lon + lat) or not (-180 <= lon <= 180 and -90 <= lat <= 90):
                raise ValueError("Invalid coordinate")
        except (ValueError, TypeError):
            omitted["invalidCoordinate"] += 1
            continue
        if not inside_bbox(lon, lat, area["bbox"]):
            omitted["outsideStudyRectangle"] += 1
            continue
        points.append({"type": "Feature", "id": identifier,
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"id": identifier, "name": row.get("nom_estab", ""),
                           "activityCode": row["codigo_act"], "activity": row.get("nombre_act", ""),
                           "employeeSize": row.get("per_ocu", ""), "municipality": row.get("municipio", "")}})
    point_path = OUTPUT / "denue-manufacturing-points.geojson"
    points_doc = {"type": "FeatureCollection", "features": points}
    point_path.write_text(json.dumps(points_doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    forward = Transformer.from_crs(4326, 32614, always_xy=True)
    backward = Transformer.from_crs(32614, 4326, always_xy=True)
    cells = defaultdict(int)
    for point in points:
        x, y = forward.transform(*point["geometry"]["coordinates"])
        cells[(math.floor(x / 1000), math.floor(y / 1000))] += 1
    grid = []
    for (col, row), count in sorted(cells.items()):
        x, y = col * 1000, row * 1000
        ring = [backward.transform(px, py) for px, py in [(x, y), (x+1000, y), (x+1000, y+1000), (x, y+1000), (x, y)]]
        grid.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]},
                     "properties": {"count": count, "gridCellKm2": 1, "sourceId": "denue-2026-05"}})
    (OUTPUT / "denue-manufacturing-grid.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": grid}, separators=(",", ":")), encoding="utf-8")
    metadata = {"edition": "05/2026", "publicationDate": "2026-05-20", "dateMeaning": "official inventory edition publication date, not establishment opening date",
                "areaId": "monterrey", "area": area, "boundaryNote": "Fixed study rectangle; not official metropolitan boundary",
                "provenance": provenance, "csvMember": filename, "encoding": encoding, "columns": columns,
                "counts": dict(counts), "omitted": dict(omitted), "retainedManufacturingPoints": len(points),
                "gridCells": len(grid), "gridCrs": "EPSG:32614", "gridCellSizeMeters": 1000,
                "scianPrefixes": ["31", "32", "33"], "method": "Filter SCIAN manufacturing sectors 31–33, deduplicate official id, retain valid points inside fixed rectangle. Aggregate points in 1 km UTM grid for optional overview.",
                "warnings": ["Inventario administrativo; no representa consumo o extracción de agua.", "El estrato de personal no es un número exacto de empleados.", "No se infiere crecimiento histórico a partir de la fecha de alta.", "Celdas en el borde contienen solamente establecimientos dentro del rectángulo; no interpretar como densidad completa de la celda."]}
    write_json(OUTPUT / "denue-metadata.json", metadata)
    result = envelope()
    result["sources"] = [{"id": "denue-2026-05", "title": "DENUE 05/2026 · manufactura de Nuevo León", "provider": "INEGI",
        "url": DENUE_URL, "retrievedAt": provenance["retrievedAt"], "license": "Términos de Libre Uso de la Información del INEGI. Fuente: INEGI, DENUE 05/2026; selección y agregación por AQUA PULSE.",
        "version": "05/2026", "spatialCoverage": area, "temporalResolution": "single published inventory snapshot", "units": "establishment count", "method": metadata["method"],
        "releaseUrl": "https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2026/denue/DENUE2026_05.pdf"}]
    result["observations"] = [{"id": "manufacturing-monterrey-2026-05", "areaId": "monterrey", "variable": "manufacturing_establishments",
        "date": "2026-05-20", "value": len(points), "unit": "count", "sourceId": "denue-2026-05", "quality": "observed",
        "assets": {"metadata": "/data/urban/denue-metadata.json"}, "flags": ["administrative_snapshot", "not_water_consumption", "fixed_rectangle_not_official_metro_boundary"]}]
    for suffix, title in [("points", "Establecimientos manufactureros · DENUE 05/2026"), ("grid", "Conteo manufacturero en cuadrícula de 1 km · DENUE")]:
        result["layers"].append({"id": f"denue-manufacturing-{suffix}", "areaId": "monterrey", "role": "manufacturing_establishments", "title": title,
            "kind": "geojson", "date": "2026-05-20", "sourceId": "denue-2026-05", "url": f"/data/urban/denue-manufacturing-{suffix}.geojson",
            "units": "establishment count", "quality": "observed", "legend": {"color": "#f2b86b", "label": "Manufactura SCIAN 31–33"}, "warnings": metadata["warnings"]})
    result["warnings"] = metadata["warnings"]
    write_json(OUTPUT / "denue.json", result)
    merge_index()
    print(f"DENUE ready: {len(points)} manufacturing points, {len(grid)} cells, source={provenance['bytes']} bytes", flush=True)
    return result
