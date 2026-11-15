# Official storage and meteorology

The first delivery contains authentic, partial historical coverage. It does not claim continuous daily storage from 2015 to the present.

## Artifacts

- `public/data/hydrology/storage.json`: 87 published observations, 29 per reservoir, five official sources. Monthly October 2021–September 2022 and October 2023–September 2024, plus exact dated observations in 2022, 2023, 2024 and 2026. Nine values are official estimates, clearly marked.
- `public/data/hydrology/weather.json`: daily ERA5 reanalysis, June–August 2022 and June–July 2024, all three reservoirs. Four variables per day: precipitation, mean temperature, mean relative humidity and reference evapotranspiration. 1,836 observations; about 605 kB.
- SIH CSV imports create a separate `storage-sih-<area>.json`. They deliberately do not overwrite or silently merge the reviewed report artifact.

`storage` values are hm³ (the same volume as Mm³). They are not inferred from satellite water area. Monthly `date: YYYY-MM` retains the source's date precision; `periodStart` and `periodEnd` locate that month but are not measurement timestamps. Do not relabel monthly values as daily measurements or monthly means. Exact-day and monthly sources should be visually distinguishable. Do not connect across missing years. A combined total requires the same date **and** granularity for all three reservoirs.

## Reproduce

Requires Node 22 or newer; no new dependencies or API keys.

```powershell
node processing/hydrology/build-storage.mjs
node processing/hydrology/fetch-weather.mjs
node --test tests/hydrology.test.mjs
```

The weather script uses cached raw provider responses under the ignored `processing/hydrology/cache/` directory when available. It records actual retrieval times, exact API URLs, returned grid coordinates and SHA-256. A provider error preserves already shipped data if no new observations can be produced. No credentials are read.

## Source verification

1. [CONAGUA/SMN annual cyclone report 2024, page 12](https://smn.conagua.gob.mx/tools/DATA/Ciclones%20Tropicales/Resumenes/2024.pdf#page=12): downloaded, text extracted and table visually checked. The table has **June 16 and June 25, 2024**. A nearby paragraph says June 26 and gives a total inconsistent with the table. We retain the table's dates and individual values; its three June 25 values sum to **1157.19 hm³**, not the paragraph's total. File SHA-256: `f4c6b6f78417cf5144bbe627d2894857c8cc38a2df20ea752a64449a8ac4e642`.
2. [SADM publication containing the CONAGUA table, page 21](https://web.sadm.gob.mx/SADM/archivos/uploaded_files/01_NUEVO_LEON_INFORMA_01_DE_FEBRERO_2023.pdf#page=21): downloaded and visually checked. The exact dates are **January 9, 2022 and January 9, 2023**; the filename is not the observation date. The columns are volume, not capacity or elevation. SHA-256: `968d3105ff1b309d2e32d8cb7d179269b74c4f1fb7a56c5e1784caf83acba99b`.
3. Nuevo León statistical annexes 2022 (printed page 152) and 2024 (table “Capacidad y nivel de almacenamiento de agua en las principales presas”; exact PDF page unverified): numerical tables read from the indexed text of the official PDFs. Direct file downloads returned HTTP 403. Those records include `source_pdf_download_blocked`; source metadata discloses the access method. They have no claimed PDF hash or visual verification. September 2022 and August–September 2024 are identified by the reports as estimates. The 2024 report's published total includes Libertad; it is not used for the three-reservoir total.

## Chart integration

Load `/aqua-chart.css` and import `createStorageChart` from `/aqua-chart.mjs`. Pass the observations (including root-generated combined totals), sources, reservoir descriptors and `onSelectDate(date)`. The returned API has `setDate(date)`, `setRange('2022' | 'alberto' | 'all')` and `destroy()`. `all` aliases the internal `archive` range. Setting the date updates the cursor without silently changing the chosen range. The initial range is 2022; the Alberto view uses exact-day records only.
4. [SADM levels page](https://ayd.sadm.gob.mx/SADM/index.jsp?id_html=niveles): the page explicitly says **October 12, 2026**. It is a dated observation, not today's level. Its capacity figures are internally inconsistent, so this artifact stores only individual volumes and does not calculate capacity percentages.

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

[Open-Meteo's historical API](https://open-meteo.com/en/docs/historical-weather-api) is queried with `models=era5` and `timezone=America/Mexico_City`. ERA5 supplies all four requested variables. An actual comparison request using `era5_land` returned null precipitation and ET₀; that model is not used here. Source metadata distinguishes requested reservoir points from returned coarse grid cells. These are model estimates, not rain-gauge observations or catchment averages. ET₀ is not directly equal to lake evaporation. This delivery does not produce storage forecasts.
