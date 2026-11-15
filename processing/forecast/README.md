# Persistence and exploratory storage scenarios

This module is a functional reference, not an operational reservoir forecast. It never derives storage from satellite area or converts weather forecasts into reservoir inflow.

## Reproduce

```powershell
node processing/forecast/build.mjs
node --test tests/forecast.test.mjs
```

The builder reads existing `public/data/hydrology/storage.json` without changing it. Public outputs are `public/data/forecast/index.json` and `weather-response.json`. The latter preserves the actual small weather API response, retrieval time, request URL and SHA-256. ERA5 raw response is in the ignored `processing/forecast/cache/`; its URL and hash remain in the index. Delete only the relevant cache file to deliberately refresh a same-day snapshot; ordinary builds reuse it.

The verified snapshot was retrieved on 15 November 2026. It includes NOAA GFS via Open-Meteo for 15–30 November, at the three requested reservoir points; daily precipitation, mean temperature and mean relative humidity are model outputs. Model initialization/issuance time is absent from this API response, so `modelRunAt`/`weatherIssuedAt` are null. `retrievedAt` is not model issuance.

ERA5 uses a fixed model and 2015–2024 dates. Each of the twelve monthly summaries has ten complete years at each point. Rain is the average of complete monthly totals, and temperature/humidity the average of their monthly daily means. This ten-year reference is not a 30-year climatological normal. Neither dataset is a basin average or station observation.

Sources: [Open-Meteo forecast API](https://open-meteo.com/en/docs), [historical weather API](https://open-meteo.com/en/docs/historical-weather-api). The exact live requests and response hashes are in the artifact.

## What the archive supports

126 storage records comprise 114 observed and twelve officially estimated records. Each reservoir has six exact daily observations and 32 observed monthly records in three discontinuous blocks. Estimates and gaps are excluded from fitting and diagnostics. The latest SADM records are November 3, 2026; all earlier observations remain unchanged. `node processing/forecast/refresh-storage.mjs` updates only the storage SHA-256, audit and retrospective diagnostics, preserving original weather/climate responses and retrieval dates.

The current UI starts each scenario at that reservoir's latest observed record, independently of the map calendar. Horizons are counted from the record date; if the target date has passed, the interface explicitly requests newer records instead of moving an old measurement to today. Historical exploration uses its own cutoff, with no future observations. Scenario values remain exploratory and cannot establish metropolitan supply adequacy without demand, operations and additional sources.

Persistence is scored retrospectively against contiguous monthly records at one, two and three nominal months. Each reservoir has 29, 26 and 23 pairs, respectively. These pairs overlap. Their measurement days and historical publication times are unknown, so they are hindsight diagnostics, not proof of a historical forecast service or independent exact-day validation.

| Reservoir | 1-month MAE hm³ | 2-month MAE hm³ | 3-month MAE hm³ |
| --- | ---: | ---: | ---: |
| Cerro Prieto | 12.53 | 18.29 | 23.66 |
| La Boca | 2.28 | 3.54 | 5.13 |
| El Cuchillo | 49.67 | 76.17 | 100.80 |

Exact daily 30/60/90-day validation has **zero pairs** for every reservoir. No interval or future probability is inferred from the monthly errors. The complete scores and dated pairs are preserved in the index.

## Model and time policy

Persistence repeats the latest observed official storage at or before the selected cutoff. Its actual date and age remain visible; it does not assert the present volume. Monthly origin records disclose their unknown measurement day and are ordered by the interval endpoint.

The two alternatives take P25/P75 of consecutive observed monthly changes before the selected cutoff, with a minimum of six pairs as an implementation guard, not a statistical validation threshold. They apply `max(0, base + monthlyChange * horizonDays / 30)`. Approximating a nominal month by thirty days is explicit. P25/P75 describe the historical sample and are not probabilities, confidence bounds or wet/dry weather forecasts. There is no assumed upper capacity or representation of operations, inflows, evaporation or spills. Zero clipping is disclosed.

The current weather panel is independent from the historical slider and the storage calculation. It always displays the actual weather coverage and retrieval timestamp. Missing rainfall remains null, not zero.

## Frontend integration

Import `createForecast` from `/aqua-forecast.mjs` and load `/aqua-forecast.css`. Pass the existing storage/weather envelopes plus `/data/forecast/index.json` as `forecastData`. The module does not fetch or require a backend.

`createForecast(container, {storage, weather, forecastData, selectedDate, onChange})` returns `setDate`, `setReservoir`, `getState`, `destroy`. `onChange` receives a detached state object on initialization and changes. Setters ignore unchanged values and unsupported reservoir identifiers. Root may call `setDate` whenever the master timeline moves and `setReservoir` when a card changes.

State includes reservoirId, horizon, scenario, baselineStorage, storageDate, storageGranularity, forecastOrigin, targetDate, projectedStorage, monthlyChange, historicalChangeCount, inputAgeDays, clippedAtZero, uncertaintyLabel, sourceIds, weatherIssuedAt, weatherRetrievedAt, weatherPeriodStart, weatherPeriodEnd, weatherSourceId, rainfallNext7Days and weatherContextIsIndependent. The weather period is independent and must be preserved by downstream advice.

Seven tests verify temporal exclusion, missingness, actual archive scores, weather response provenance and DOM behavior. They do not verify browser layout or scientific forecast accuracy.
