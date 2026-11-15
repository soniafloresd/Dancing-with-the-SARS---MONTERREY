"""Fixed, disclosed study rectangles. These are not official metro boundaries."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "public" / "data" / "urban"
CACHE = Path(__file__).resolve().parent / "cache"
AREAS = {
    "monterrey": {"name": "Rectángulo de estudio Monterrey", "bbox": [-100.60, 25.50, -100.00, 26.00]},
    "cerro-prieto": {"name": "Entorno de Cerro Prieto", "bbox": [-99.52, 24.82, -99.34, 24.98]},
    "la-boca": {"name": "Entorno de La Boca", "bbox": [-100.18, 25.39, -100.11, 25.46]},
    "el-cuchillo": {"name": "Entorno de El Cuchillo", "bbox": [-99.45, 25.59, -99.20, 25.78]},
}
STAC_URL = "https://earth-search.aws.element84.com/v1/search"
GHSL_ROOT = "https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_BUILT_S_GLOBE_R2023A"
DENUE_URL = "https://www.inegi.org.mx/contenidos/masiva/denue/denue_19_csv.zip"


def ghsl_url(year):
    name = f"GHS_BUILT_S_E{year}_GLOBE_R2023A_54009_100"
    return f"{GHSL_ROOT}/{name}/V1-0/tiles/{name}_V1_0_R6_C9.zip"
