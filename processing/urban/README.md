# Urban and satellite preparation

Run from the repository root with the shared Python environment (rasterio, numpy, Pillow, requests, pyproj). No API keys are needed. Raw inputs remain in ignored `processing/urban/cache/`; only compact derived assets and source metadata go into `public/data/urban/`.

```powershell
.venv/Scripts/python processing/urban/build.py --stage satellite --since 2026-08-01 --until 2026-11-15
.venv/Scripts/python processing/urban/build.py --stage ghsl --epochs 1975,2020
.venv/Scripts/python tests/urban_test.py
```

The target historical GHSL series has ten nominal epochs: **1975, 1980, 1985, 1990, 1995, 2000, 2005, 2010, 2015 and 2020**. The current `ghsl.json` lists only completed real artifacts and is authoritative about availability. The intermediate epochs are official GHSL raster estimates, not values interpolated by this application. To prepare only the eight intermediate epochs while preserving existing 1975/2020 artifacts:

```powershell
.venv/Scripts/python processing/urban/build.py --stage ghsl --epochs 1980,1985,1990,1995,2000,2005,2010,2015
```

The processor rejects projected epochs 2025/2030. It preserves other completed epochs by ID and publishes JSON indexes by atomic replacement after each completed image/epoch. If JRC times out, rerun the command: completed downloads are cached and published epochs remain intact. Existing Sentinel-2 context assets remain independent and retain their acquisition dates.

**Delivery checkpoint, 2026-11-15:** six real GHSL epochs are published: 1975, 1980, 1985, 1990, 1995 and 2020. Epochs 2000, 2005, 2010 and 2015 remain missing after two retry rounds against the official JRC server. The 2000/2005 requests ended in read timeouts; 2010/2015 returned HTTP errors after earlier timeouts. A request to the previously accessible 1975 source also timed out during the outage. The missing epochs are explicitly listed in `ghsl.json` and its warnings; no synthetic values or images replace them. Resume only those four epochs when the source is available:

```powershell
.venv/Scripts/python processing/urban/build.py --stage ghsl --epochs 2000,2005,2010,2015
```

**DENUE processing is disabled in this MVP.** `--stage denue` raises an explicit error before any DENUE download or output. Use the specific `satellite`, `ghsl` or `index` stages; the default/`all` flow eventually reaches the disabled DENUE stage after its preceding stages. The old DENUE implementation is retained as `_build_denue_unverified_legacy` for review, and the public builder never invokes it.

Re-enabling DENUE requires a reviewed edition manifest binding the official edition and publication date to release evidence and the exact archive SHA-256. Verify the actual file hash, including cached files, before processing or publishing. The bulk-download URL is mutable: its future contents must not inherit May 2026 labels merely because the URL is unchanged. Retrieval time, HTTP `Last-Modified` and a stored checksum alone do not establish the inventory edition. No DENUE artifacts are published by the current MVP.

## Interpretation and geometry

- Satellite images are genuine dated Sentinel-2 L2A RGB crops. Public Earth Search COGs are read using range requests. A scene must have at least 90% clear SCL pixels and 98% valid image pixels in the crop. These are display selection thresholds, not validation of a hydrological measurement. No water metrics are derived from these backgrounds.
- All image overlays are explicitly reprojected to north-up EPSG:4326 and include Leaflet bounds, affine transform, dimensions, provenance and source acquisition date. Raw UTM images must never be placed directly in a Leaflet rectangle.
- GHSL values already contain square metres of built-up surface per 100 m grid cell. Sum the values and divide by 1e6; do not multiply by pixel area. Raster cells are selected by centre against a densified projected boundary. The same fixed rectangle is used for every epoch.
- The fixed rectangle `[-100.60, 25.50, -100.00, 26.00]` is labelled **Rectángulo de estudio Monterrey**. It is not an official metropolitan boundary. Compare epochs within this rectangle only.
- GHSL is estimated historical built surface, not a measurement of industry or water use. The nominal epoch date does not describe an individual acquisition.
- The preserved, disabled DENUE implementation selects establishments in SCIAN sectors 31–33; those records would not measure water withdrawal. INEGI's 05/2026 bulletin was published on 2026-05-20, but that fact does not identify an arbitrary later download from the mutable URL. No history may be inferred from establishment registration dates.
- Dynamic World is not included without a separately verified scientific export. The public catalog and product documentation were accessible; the official collection API returned HTTP 401 without authentication on 2026-11-15. See [the access assessment](DYNAMIC_WORLD_ACCESS.md) and [machine-readable check](../../public/data/urban/dynamic-world-access.json). Public visualization access is not treated as a numeric export.

## Sources and reuse

1. [Sentinel-2 COG registry](https://registry.opendata.aws/sentinel-2-l2a-cogs/) and [Copernicus legal notice](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice). Display `Contains modified Copernicus Sentinel data 2026` and credit ESA/Copernicus and Element 84 delivery.
2. [GHSL use conditions](https://human-settlement.emergency.copernicus.eu/GHSLWeGenerateData.php): CC BY 4.0. Cite Pesaresi & Politis (2023), DOI 10.2905/9F06F36F-4B11-47EC-ABB0-4F8B7B1D72EA, and Pesaresi et al. (2024), DOI 10.1080/17538947.2024.2390454. Derived crops/aggregations are project transformations.
3. [DENUE Nuevo León bulk download](https://www.inegi.org.mx/contenidos/masiva/denue/denue_19_csv.zip), [05/2026 release](https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2026/denue/DENUE2026_05.pdf) and [INEGI terms](https://www.inegi.org.mx/contenidos/inegi/doc/terminos_info.pdf). Credit INEGI and disclose filtering/aggregation.

The local fallback uses our attributed derived imagery; it never bundles tiles scraped from OpenStreetMap, Apple, Google or Esri.
