# AQUA PULSE — artifact contract v1

All output is real, sourced and reproducible. The frontend consumes small static artifacts. Raw downloads, credentials, signed URLs and Python environments must not be committed.

## Ownership
Root owns shared shell, server, package/deployment config, README, this contract and `tasks/board.md`. SAR owns `processing/sar/`, `public/data/sar/`, `tests/sar*`. Hydrology owns `processing/hydrology/`, `public/data/hydrology/`, `tests/hydrology*`. Urban owns `processing/urban/`, `public/data/urban/`, `tests/urban*`. Only root commits/pushes. Agents must not edit shared files or run Git mutations.

## Shared envelope
Each dataset index is `{schemaVersion:1, generatedAt, status:'ready'|'partial'|'unavailable', sources:[], observations:[], layers:[], warnings:[]}`. Empty arrays are allowed; fictional values are not. The paths are `/data/sar/index.json`, `/data/hydrology/storage.json`, `/data/hydrology/weather.json`, `/data/urban/index.json`.

`sources[]`: `{id,title,provider,url,retrievedAt,license,version?,sensor?,maturity?,spatialCoverage,temporalResolution,units,method?,resolutionMeters?,pixelSpacingMeters?}`. `url` and asset URLs must not contain access tokens. Keep retrieval provenance and exact source version. Independent sources must have independent IDs.

`observations[]`: `{id,areaId,variable,date,value,unit,sourceId,quality,coverageFraction?,periodStart?,periodEnd?,assets?,flags?:[]}`. areaId is `cerro-prieto`, `la-boca`, `el-cuchillo`, or `monterrey`. date is actual ISO acquisition/observation date, not invented timeline position. value is number or null. quality is `observed`, `estimated`, `processed_unvalidated`, `validated`, `failed_quality`, or `unavailable`. Source maturity is separate from project quality.

Monthly-only sources use reduced ISO `YYYY-MM` and `granularity:'month'` with periodStart/periodEnd. Never invent a daily measurement. Source metadata states monthly resolution. The UI labels the month and uses the end of its reported interval only for temporal ordering, not as a claimed acquisition date. Year-only urban epochs use `YYYY` and `granularity:'year'` with the same distinction.

`assets`: `{maskGeojson?,radarImage?,image?,bounds?,metadata?}`. URL strings start `/data/...`; `bounds` are Leaflet `[[south,west],[north,east]]` EPSG:4326. GeoJSON coordinates are longitude/latitude. PNG/WebP overlays must be reprojected north-up to EPSG:4326 before using those bounds. Image opacity must never imply no-data is water.

`layers[]`: `{id,title,kind:'geojson'|'image',date,sourceId,url,bounds?,units,quality,legend?,warnings?:[]}` for independent background/industry/urban layers. Include units and native spatial resolution in source descriptors.

NISAR browse uses a separate `/data/sar/nisar-browse.json` envelope with no numeric observations. Its layers have `role:'nisar_browse'`, `quality:'visualization_only'`, actual UMM acquisition timestamp, GIBS mosaic date and independently checked `Layer-Time-Actual`. A validated source collection does not validate an RGB-derived measurement. GIBS visualization spacing and exported PNG spacing are separate from native scientific resolution. The timeline groups this daily visualization by real UTC acquisition day; it never inserts NISAR into the 2022 series.

## Metrics
- SAR: variable `surface_water_area`, unit `km2`. Store real mask + radar overview, validity coverage, algorithm/parameters in sidecar metadata. Independent S1 and NISAR series. No area when quality fails; source JRC max extent is an AOI, never current water.
- Storage: variable `storage`, unit `hm3`. Missing dates/values remain missing. Root derives combined storage only on exact common dates for all 3 reservoirs. A reported fill percentage may be copied from its cited source and original date; deriving one requires an independently documented capacity consistent with source/date. This application does not derive percentages or add them across reservoirs.
- Weather: `precipitation` mm/day, `temperature` degC, `relative_humidity` %, `et0` mm/day. Label reanalysis/model vs station measurement. Preserve provider date granularity.
- Urban: `built_up_area` km2 in fixed named boundary; observed/estimated epochs only. Industry points use `manufacturing_establishments` count and real snapshot date, not fabricated historical values.

## Demo gate
First target: one real Sentinel-1 date ×3 reservoirs, one authentic official storage chart, working timeline. Annual history and advanced features follow. Sources are visible in UI and exports. On authentication failures continue independent work and document exact setup, never harvest credentials.
# Iteration 2 additions

`requestedDate` is a calendar query, not an observation. It may have year/month/day precision. `effectiveDate` limits the current period to today. Each layer still carries its actual acquisition/observation date and quality, and the UI distinguishes in-period, held, rejected and unavailable evidence.

Official storage observations may include `fillPercentage`, `fillPercentageUnit: "%"`, and `fillPercentageMethod: "reported_by_source_not_recalculated"`. This optional quantity comes from the same cited report/period as volume. It is not calculated with a permanent reservoir capacity and must not be summed across reservoirs. Percentages over 100 are retained as published. No percentage is fabricated for records without one.
