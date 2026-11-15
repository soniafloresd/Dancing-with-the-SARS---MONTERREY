# Official storage and meteorology

Iteration 2 contains authentic, partial historical coverage. It does not claim continuous daily storage from 2015 to the present. The separate forecast module explores persistence and historical-change scenarios; it is not an operational hydrological forecast.

## Artifacts

- `public/data/hydrology/storage.json`: 126 published observations, 42 per reservoir, seven official source records. There are 114 observed and twelve officially estimated records, with estimates clearly marked. Monthly blocks cover October 2021–September 2022, October 2023–September 2024 and October 2024–September 2025, plus exact dated observations in 2022, 2023, 2024 and 2026. The latest included exact date is November 3, 2026; it does not assert today's storage. All 123 earlier observations are preserved unchanged.
- `public/data/hydrology/weather.json`: daily ERA5 reanalysis, June–August 2022 and June–July 2024, all three reservoirs. Four variables per day: precipitation, mean temperature, mean relative humidity and reference evapotranspiration. 1,836 observations; about 605 kB.
- SIH CSV imports create a separate `storage-sih-<area>.json`. They deliberately do not overwrite or silently merge the reviewed report artifact.

`storage` values are hm³ (the same volume as Mm³). They are not inferred from satellite water area. Monthly `date: YYYY-MM` retains the source's date precision; `periodStart` and `periodEnd` locate that month but are not measurement timestamps. Do not relabel monthly values as daily measurements or monthly means. Exact-day and monthly sources should be visually distinguishable. Do not connect across missing years. A combined total requires the same date **and** granularity for all three reservoirs.

## Reproduce

Requires Node 22 or newer; no new dependencies or API keys.

```powershell
node processing/hydrology/build-storage.mjs
node processing/forecast/refresh-storage.mjs
node processing/hydrology/fetch-weather.mjs
node --test tests/hydrology.test.mjs
```

The weather script uses cached raw provider responses under the ignored `processing/hydrology/cache/` directory when available. It records actual retrieval times, exact API URLs, returned grid coordinates and SHA-256. A provider error preserves already shipped data if no new observations can be produced. No credentials are read.

## Source verification

1. [CONAGUA/SMN annual cyclone report 2024, page 12](https://smn.conagua.gob.mx/tools/DATA/Ciclones%20Tropicales/Resumenes/2024.pdf#page=12): downloaded, text extracted and table visually checked. The table has **June 16 and June 25, 2024**. A nearby paragraph says June 26 and gives a total inconsistent with the table. We retain the table's dates and individual values; its three June 25 values sum to **1157.19 hm³**, not the paragraph's total. File SHA-256: `f4c6b6f78417cf5144bbe627d2894857c8cc38a2df20ea752a64449a8ac4e642`.
2. [SADM publication containing the CONAGUA table, page 21](https://web.sadm.gob.mx/SADM/archivos/uploaded_files/01_NUEVO_LEON_INFORMA_01_DE_FEBRERO_2023.pdf#page=21): downloaded and visually checked. The exact dates are **January 9, 2022 and January 9, 2023**; the filename is not the observation date. The columns are volume, not capacity or elevation. SHA-256: `968d3105ff1b309d2e32d8cb7d179269b74c4f1fb7a56c5e1784caf83acba99b`.
3. Nuevo León statistical annexes 2022 (printed page 152) and 2024 (table “Capacidad y nivel de almacenamiento de agua en las principales presas”; exact PDF page unverified): numerical tables read from the indexed text of the official PDFs. Direct file downloads returned HTTP 403. Those records include `source_pdf_download_blocked`; source metadata discloses the access method. They have no claimed PDF hash or visual verification. September 2022 and August–September 2024 are identified by the reports as estimates. The 2024 report's published total includes Libertad; it is not used for the three-reservoir total.

The [2025 statistical annex](https://www.nl.gob.mx/sites/default/files/repositorio/4o_INFORME/cuarto_informe_anexo_estadistico.pdf) adds October 2024–September 2025, with September 2025 identified as an official estimate. Its numerical table was read from the indexed text of the official document; direct download returned HTTP 403. No file hash, exact page or visual PDF verification is claimed. Individual volumes are retained; the total includes another reservoir and is not used. Reported percentages do not justify assuming a constant capacity denominator or using them to convert SAR area into volume.

## Chart integration

Load `/aqua-chart.css` and import `createStorageChart` from `/aqua-chart.mjs`. Pass the observations (including root-generated combined totals), sources, reservoir descriptors and `onSelectDate(date)`. The returned API has `setDate(date)`, `setWindow(year | null)`, `setRange('2022' | 'alberto' | 'all')` and `destroy()`. `all` aliases the internal `archive` range. The dashboard initializes the chart to the global calendar year. `setDate` changes the cursor; `setWindow` synchronizes the annual context without resetting a selected preset on an unchanged-year echo. The Alberto view uses exact-day records only.
4. [SADM levels page](https://ayd.sadm.gob.mx/SADM/index.jsp?id_html=niveles): the earlier October 12, 2026 record remains intact. A new check on November 15 found an explicit **November 3, 2026** cut: La Boca 38.701, Cerro Prieto 248.947 and El Cuchillo 714.228 Mm³ (= hm³). Their sum is 1001.876 hm³; the page's 1001.8 total and capacity figures are not used. These are dated observations, not today's levels. The page is mutable; selected factual text and provenance are saved in `public/data/hydrology/evidence/sadm-levels-2026-11-03*.json`. The web reader exposed the official text; direct HTTP download failed, so no original HTML hash or visual inspection is claimed.

PDF raw files and rendered checks are in the ignored `processing/hydrology/downloads/` directory; they are not required to run the app. The transcription and provenance are preserved in `official-facts.mjs` and the generated artifact.

## SIH access and importing the full history

The [official index](https://sih.conagua.gob.mx/presas.html) publishes:

| App reservoir | Verified SIH key | Official name | CSV |
|---|---|---|---|
| Cerro Prieto | CPRNL | José López Portillo | [CPRNL.csv](https://sih.conagua.gob.mx/basedatos/Presas/CPRNL.csv) |
| La Boca | LBCNL | Rodrigo Gómez | [LBCNL.csv](https://sih.conagua.gob.mx/basedatos/Presas/LBCNL.csv) |
| El Cuchillo | CCHNL | Cuchillo Solidaridad | [CCHNL.csv](https://sih.conagua.gob.mx/basedatos/Presas/CCHNL.csv) |

The names and keys were read from the [official open-data catalog mirror](https://repodatos.atdt.gob.mx/api_update/conagua/estaciones_sistema_informacion_hidrologica/presas_sih.csv), HTTP 200. On 2026-11-15, SIH automated HTTP requests self-redirected and then returned HTTP 403 with normal session cookies; the separately documented public FTP connection timed out. No access control was bypassed. No personal API key is documented for these public CSVs.

If the links open in a normal browser, save the CSVs locally under the ignored downloads directory. Inspect actual headers, date format, missing-value codes, units and first/last dates. **The source CSV schema could not yet be verified**, so the importer requires explicit columns and units and refuses to guess. Example syntax, with placeholders to replace with the actual column names:

```powershell
node processing/hydrology/import-sih.mjs --file processing/hydrology/downloads/CPRNL.csv --area cerro-prieto --date-column ACTUAL_DATE_HEADER --value-column ACTUAL_STORAGE_HEADER --unit Mm3
```

Optional dialect flags: `--delimiter semicolon --decimal comma --header-row 3` (zero-based header row). ISO `YYYY-MM-DD` and `DD/MM/YYYY` dates are accepted. Missing values stay null; missing dates stay absent; conflicting dates, malformed numbers and negative volumes fail. Supported explicit units: `hm3`, `Mm3`, `m3`. An engineer must review the output before integrating it with report data.

## Weather limits

[Open-Meteo's historical API](https://open-meteo.com/en/docs/historical-weather-api) is queried with `models=era5` and `timezone=America/Mexico_City`. ERA5 supplies all four requested variables. An actual comparison request using `era5_land` returned null precipitation and ET₀; that model is not used here. Source metadata distinguishes requested reservoir points from returned coarse grid cells. These are model estimates, not rain-gauge observations or catchment averages. ET₀ is not directly equal to lake evaporation.

## Separate exploratory scenarios

[The forecast module](../forecast/README.md) reads this storage artifact without changing it. Persistence repeats the latest observed official volume at or before the selected cutoff. Alternatives apply historical P25/P75 monthly changes to 30/60/90-day horizons, with a zero lower bound. There is no regression, rainfall-to-volume calibration, SAR-area conversion or operational forecast claim. Official estimates and gaps are excluded from the change sample and diagnostics.

Each reservoir has 29, 26 and 23 overlapping retrospective pairs at one, two and three nominal months, but zero exact daily validation pairs at 30/60/90 days. Monthly measurement days and original publication times are unknown. The forecast module's NOAA GFS snapshot and ten-year ERA5 reference are independent weather context, not volume-model inputs. [Profile advice](../../docs/advisory.md) preserves these limits and the actual source dates.
