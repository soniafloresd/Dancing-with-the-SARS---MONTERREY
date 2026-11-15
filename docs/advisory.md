# Advice linked to evidence

Status: implemented under iteration 2. Educational, deterministic rules for citizens and farmers; no chatbot, external AI API or credentials.

`createAdvisory(container, {forecastState, storage, reservoirs})` from `/aqua-advisory.mjs` returns `update(forecastState)` and `destroy()`. Load `/aqua-advisory.css`. Initialize after creating the forecast module and pass its `getState()`. On subsequent forecast changes call `update`. Profile selection stays local and survives updates.

The view uses the forecast state's actual base volume/date, origin, input age, scenario and precipitation window. It does not calculate filling percentages, thresholds for low/critical storage, drought probabilities or service interruptions. The direction comes from the numeric scenario difference, never from assuming P75 is positive or P25 is dry. Household conservation actions remain useful regardless of the scenario.

The independent weather context shows `weatherPeriodStart`, `weatherPeriodEnd` and `weatherRetrievedAt`. It does not relabel current weather as a forecast issued at a historical slider date. `weatherIssuedAt` is unknown for the stored Open-Meteo response. Missing rainfall remains missing; a zero model total does not diagnose drought.

The advice stops using rainfall as current when retrieval is at least five days old, its seven-day window has ended, or retrieval age cannot be verified. This is a conservative interface refresh rule, not a scientific skill threshold. Age is measured against the current date, independently of the historical exploration date; the original dates remain visible.

## Foundation

- [CONAGUA household guide](https://www.conagua.gob.mx/CONAGUA07/contenido/documentos/Recomendaciones%20para%20ahorrar%20el%20agua.pdf): maintenance, efficient household use and garden watering according to need.
- [SADM Programas, leak section](https://express.sadm.gob.mx/SADM/index.jsp?id_html=programas): investigate unusual household consumption and inspect possible interior leaks. The app does not quote financial-program conditions.
- [FAO 56, chapter 8](https://www.fao.org/4/x0490e/x0490e0e.htm): consider soil water balance, roots and crop water demand when planning irrigation.
- [FAO effective rainfall](https://www.fao.org/4/x5560e/x5560e04.htm): distinguish precipitation from water available to crops.
- [Open-Meteo API](https://open-meteo.com/en/docs): the weather context is a dated numerical forecast, with provenance in the forecast artifact.

The exact inspected sections, source dates and scope are recorded in `/data/advisory/sources.json`. Each visible action links its foundation. The rule connecting a general practice to a selected scenario is AQUA PULSE's interpretation; the source did not issue personalized instructions.

## Rules and limits

Citizens receive household-loss review or general efficient-use actions, garden/rain context, and consumption/meter checks. Farmers receive field water-balance planning, effective-rain/monitoring context, and crop/soil information needs. The application does not prescribe irrigation doses or automatically cancel irrigation based on forecast rain. Storage does not equal allocated water or household supply.

Tests cover changing profiles and scenarios, source coverage, negative P75 scenarios, missing/zero rain, preservation of real dates, and UI updates. These are rule/DOM checks, not agronomic validation or visual browser testing.
