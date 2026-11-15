"""Small reproducible local preparation helpers; no API keys are required."""
import hashlib
import json
import time
import uuid
from datetime import datetime, timezone

import requests

from config import OUTPUT, CACHE


def now():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(path)


def get_json(url, params=None):
    for attempt in range(3):
        try:
            response = requests.get(url, params=params, timeout=60,
                                    headers={"User-Agent": "AquaPulseResearch/0.1"})
            response.raise_for_status()
            return response.json()
        except requests.RequestException:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def download(url, filename):
    """Cache raw files outside public output. Save checksum and retrieval provenance."""
    CACHE.mkdir(parents=True, exist_ok=True)
    destination = CACHE / filename
    sidecar = destination.with_suffix(destination.suffix + ".json")
    if destination.exists() and sidecar.exists():
        return destination, json.loads(sidecar.read_text(encoding="utf-8"))
    temporary = destination.with_suffix(destination.suffix + ".part")
    digest = hashlib.sha256()
    with requests.get(url, stream=True, timeout=(30, 240),
                      headers={"User-Agent": "AquaPulseResearch/0.1"}) as response:
        response.raise_for_status()
        with temporary.open("wb") as stream:
            for block in response.iter_content(1024 * 1024):
                if block:
                    stream.write(block)
                    digest.update(block)
        metadata = {"url": url, "retrievedAt": now(), "sha256": digest.hexdigest(),
                    "bytes": temporary.stat().st_size, "lastModified": response.headers.get("Last-Modified")}
    temporary.replace(destination)
    write_json(sidecar, metadata)
    return destination, metadata


def envelope():
    return {"schemaVersion": 1, "generatedAt": now(), "status": "ready",
            "sources": [], "observations": [], "layers": [], "warnings": []}


def leaflet_bounds(bbox):
    west, south, east, north = bbox
    return [[south, west], [north, east]]


def merge_index():
    result = envelope()
    stages = ["satellite", "ghsl", "denue"]
    found = []
    for stage in stages:
        path = OUTPUT / f"{stage}.json"
        if path.exists():
            item = json.loads(path.read_text(encoding="utf-8"))
            found.append(stage)
            for field in ["sources", "observations", "layers", "warnings"]:
                entries = item.get(field, [])
                if field == "layers":
                    for layer in entries:
                        if "role" not in layer:
                            layer["role"] = ("satellite_context" if layer["id"].startswith("satellite-") else
                                             "built_up_surface" if layer["id"].startswith("ghsl-built-") else
                                             "manufacturing_establishments")
                result[field].extend(entries)
            if item.get("status") != "ready":
                result["status"] = "partial"
    if len(found) != len(stages):
        result["status"] = "partial"
        result["warnings"].append("Pendiente de preparación: " + ", ".join(set(stages) - set(found)))
    result["warnings"].append("GHSL representa estimaciones de superficie construida. DENUE muestra establecimientos, no consumo de agua. Dynamic World no se incluye sin una exportación real verificada.")
    access_path = OUTPUT / "dynamic-world-access.json"
    if access_path.exists():
        access = json.loads(access_path.read_text(encoding="utf-8"))
        if any(check.get("name") == "earth_engine_collection_metadata" and check.get("httpStatus") == 401 for check in access.get("checks", [])):
            result["warnings"].append("Dynamic World no incluido: la API oficial respondió HTTP 401 sin autenticación en la comprobación del " + access["generatedAt"][:10] + ". Se necesita acceso autorizado a Earth Engine y una exportación científica verificada; no se han generado métricas ni capas de este producto.")
    write_json(OUTPUT / "index.json", result)
    return result
