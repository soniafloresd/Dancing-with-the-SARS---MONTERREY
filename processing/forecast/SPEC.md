# Forecast exploration, iteration 2

Status: implemented under the authorized iteration 2 scope; seven model/artifact/DOM tests passed. Browser layout and operational forecast validation are not claimed.

## Objective and boundary

Provide a working, reproducible persistence baseline and exploratory 30/60/90-day storage scenarios for three reservoirs. No operational forecast, drought probability, calibrated rainfall-to-storage relationship, or confidence interval is claimed.

## Capabilities and sequence

1. Audit official storage, preserve source dates/precision, and compute retrospective persistence errors for contiguous observed nominal monthly records. Exclude estimated records. Report exact daily-horizon availability separately.
2. Preserve a current Open-Meteo weather snapshot and an ERA5 reference period with request URLs, retrieval timestamps, payload hashes and units. Weather is context, not a model input. API response retrieval is not model issuance time.
3. Expose a browser module with reservoir, horizon and scenario controls. Select only storage and empirical changes available at or before the selected observation cutoff; no future records enter scenarios.

## Model

- Persistence: projected storage equals the latest observed official value at the cutoff.
- Historical-low/high: P25/P75 of consecutive one-month storage changes from observed records before the cutoff, requiring at least six pairs. Extrapolate the nominal-month change by horizon/30 as an explicit illustrative assumption. Clip negative storage to zero and disclose clipping. No upper capacity is assumed.
- Percentiles describe a small historical sample, not future event probabilities. Monthly observation days are unknown. Monthly hindsight evaluations are not exact-day forecast validation, and publication-time availability is unknown.
- Daily 30/60/90-day baseline metrics use exact observed daily endpoints only. Missing endpoints yield no score. Monthly evaluations require every intervening month and do not bridge missing/estimated records.

## Interface

`createForecast(container, {storage, weather, forecastData, selectedDate, onChange})` returns `setDate(date)`, `setReservoir(id)`, `getState()`, `destroy()`.

State fields: reservoirId, horizon (30/60/90), scenario (persistence/historical_low/historical_high), baselineStorage, storageDate, storageGranularity, forecastOrigin, targetDate, projectedStorage, monthlyChange, historicalChangeCount, weatherIssuedAt (nullable), weatherRetrievedAt, rainfallNext7Days (nullable), weatherContextIsIndependent, uncertaintyLabel, sourceIds.

The explicit independent weather panel uses snapshot dates, never the historical slider date. Current forecast extends only to its actual published horizon. ERA5 2015–2024 is a ten-year reference, not a 30-year climatological normal.

## Acceptance

- Missing data produce null values and meaningful empty states, never zero rainfall/storage.
- Forecast math does not change when meteorological inputs change.
- Past cutoffs exclude future storage changes; fewer than six valid pairs cannot produce percentile scenarios.
- Estimated/monthly/observed distinctions remain visible and source links are safe.
- UI callbacks and setters preserve reservoir/date state, and work without a live backend or credentials.
- Tests exercise real artifact diagnostics plus temporal leakage, missingness, horizon math and DOM interactions.

## Work plan

Implement pure model and regression cases; fetch and normalize snapshots; calculate audit/backtest artifact; implement browser component; verify these contracts; hand root the integration paths and exact limitations. Only the forecast-owned files change.
