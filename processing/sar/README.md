# Real SAR processing

This is an experimental, reproducible baseline. It creates real Sentinel-1 radar overviews and candidate open-water masks, not official water-storage measurements. No result is labeled validated until independent references have been evaluated.

## Run

From the repository root on Windows:

```powershell
.\.venv\Scripts\python.exe -m pip install -r processing/sar/requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -p 'sar*_test.py' -v
.\.venv\Scripts\python.exe processing/sar/process.py --dates 2022-07-20
.\.venv\Scripts\python.exe processing/sar/process.py --dates 2022-01-09 2022-11-17
```

`--annual` adds one actual acquisition per available year nearest July 15, using relative orbit 5 ascending and Sentinel-1A by default. `--years 2015 2018 2020 2024 2025` restricts this selection to explicit years. These are individual observations, never annual averages or a continuous annual record. The earliest selected 2015 RTC acquisition is in November and is not seasonally comparable with July. Existing observations are preserved on repeat runs. Individual `--areas` can be selected.

For the 2026 Sentinel-1D acquisitions, run each reservoir separately because the reservoir group crosses adjacent source scene boundaries. The selection requires the full source-derived reservoir AOI to be inside the actual STAC scene footprint. Catalog searches use a small bounding polygon to avoid server request-size limits; precise footprint coverage is checked locally.

```powershell
foreach ($area in @('cerro-prieto', 'la-boca', 'el-cuchillo')) {
  .\.venv\Scripts\python.exe processing/sar/process.py --years 2026 --platform sentinel-1d --areas $area
  .\.venv\Scripts\python.exe processing/sar/process.py --years 2026 --platform sentinel-1d --areas $area --latest
}
.\.venv\Scripts\python.exe processing/sar/validate_optical.py
.\.venv\Scripts\python.exe processing/sar/finalize.py
```

`--latest` selects the most recent completely covering acquisition for each requested year, solely by date and footprint, before classification. Rejected acquisitions remain in the index with a null measurement. Cross-platform comparisons with the 2022 Sentinel-1A baseline are flagged; the project has not established cross-platform quantitative equivalence. The actual source timestamp remains authoritative. Processing writes each complete observation and then atomically replaces the index; do not run multiple index writers concurrently.

## Provenance and safeguards

- Source: Microsoft Planetary Computer `sentinel-1-rtc`; VV and VH are window-read from cloud optimized GeoTIFFs. Full scenes are not downloaded. Anonymous SAS tokens remain in memory, never artifacts or logs.
- RTC source data are gamma-naught power. The display/classifier converts valid positive power to `10 log10(power)` dB. Invalid/nonpositive/nodata values are never classified as water.
- These source products use 10 m grid spacing, approximately 20 by 22 m native resolution. Grid spacing must not be described as effective spatial resolution.
- AOI: largest connected JRC Global Surface Water v1.5 maximum-observed-water component in the reservoir search box, checked against published reference coordinates and buffered 90 m. Processing refuses components reaching the box boundary or farther than 2.5 km from the reference point. The AOI is a historical observed-water envelope, not an official full-pool boundary or current water.
- Classifier v2: 3 by 3 power-domain median, initial -16 dB edge candidates, 150 m edge sampling buffer, adaptive Otsu threshold, minimum nine-pixel components, then retain the largest connected candidate component. It estimates the **dominant connected candidate open-water body**; real disconnected pools can be omitted. Thresholds are estimated from actual samples, not assigned universal water cutoffs.
- Weak histogram separation, implausible thresholds and less than 95% valid AOI coverage fail quality and produce a null public measurement. Candidate masks and diagnostics remain reviewable. The separation cutoff is a project heuristic, not a validated scientific accuracy guarantee.
- Radar PNGs are genuinely reprojected north-up into EPSG:4326, with transparent nodata. Mask GeoJSON uses longitude/latitude and 5 m geometry simplification; reported area comes from the original classified metric-grid pixels, not the simplified geometry.
- Source-backed JRC envelopes and all product source IDs, unsigned URLs, timestamps, orbit information, parameters and units are retained. Raw tiles and cropped SAR arrays live only in ignored `processing/sar/cache/`.

## Known limits and agreement diagnostics

Dark dry soil, radar shadow, wind roughening, emergent vegetation and mixed shoreline pixels can produce false positives or omissions. This baseline does not implement the full OPERA DSWx-SAR dark-land, HAND and fuzzy-logic pipeline. Geographic agreement with the historical envelope is not independent validation. Compare with cloud-masked near-date optical references before accepting quantitative trends; retain dates, reference IDs, IoU, water precision/recall and area differences. Surface extent cannot be converted into storage volume without an independently documented area/elevation/volume relationship.

`validate_optical.py` cross-checks the candidate masks against real near-date Sentinel-2 L2A SCL class 6 (water), restricted to clear vegetation/bare-ground/water classes on a common 20 m grid. SCL is another automated classification, **not ground truth**. Each result records its optical date, temporal offset, clear fraction, source ID and overlap metrics. No observation is promoted to validated status.

The dominant-component filter was selected **after inspecting the original nine 2022 v1 masks and SCL agreement**. The published cross-checks are diagnostic comparisons, not independently designed held-out validation of v2. Later acquisitions use the unchanged classifier and quality cutoffs. Missing clear optical references are explicitly recorded with no accuracy metrics. Neither model is suitable for official operational water reporting. July 2022 Cerro Prieto and El Cuchillo remain rejected even after this filter; low histogram separation is not overridden to manufacture a useful result.

`archive_v1.py` preserves the original v1 classifications as small GeoTIFFs in ignored `cache/v1-original-masks/`, reconstructed exactly from unchanged RTC windows and unchanged thresholds. The reconstruction checks original candidate pixel counts. Public `v1-values.json` preserves original areas, parameters, source IDs and archive hashes for the audit trail.

NISAR remains a separate source/series. Actual scientific pixels require an authorized normal Earthdata access session; catalog footprints do not satisfy processing. Never reuse a Sentinel-1 threshold for NISAR merely because both are SAR. Never store authentication credentials or publish signed links.

## Primary references

- [Planetary Computer anonymous access announcement](https://github.com/microsoft/PlanetaryComputer/discussions/347)
- [Planetary Computer SAS access](https://planetarycomputer.microsoft.com/docs/concepts/sas/)
- [JRC Global Surface Water v1.5 downloads and limitations](https://global-surface-water.appspot.com/download)
- [NASA practical Edge-Otsu surface-water methodology](https://appliedsciences.nasa.gov/sites/default/files/2022-09/2021Fall_MSFC_CentralAmericaDisasters_MethodologyTutorial_FD-final.pdf)
- [NASA HydroSAR surface-water guide](https://ntrs.nasa.gov/api/citations/20210020271/downloads/QuickGuide_SurfaceWaterExtent_ICIMOD_Aug2021.pdf?attachment=true)
- [OPERA DSWx-SAR full algorithm](https://github.com/opera-adt/DSWX-SAR)
- [Peer-reviewed global method including Cerro Prieto](https://www.usgs.gov/publications/towards-global-mapping-dynamic-surface-water-extents-using-sentinel-1-sar-data)
