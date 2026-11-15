# Advice linked to evidence

Status: implemented under iteration 2. Educational, deterministic rules for citizens and farmers; no chatbot, external AI API or credentials.

`createAdvisory(container, {forecastState, storage, reservoirs})` from `/aqua-advisory.mjs` returns `update(forecastState)` and `destroy()`. Load `/aqua-advisory.css`. Initialize after creating the forecast module and pass its `getState()`. On subsequent forecast changes call `update`. Profile selection stays local and survives updates.

The view uses the forecast state's actual base volume/date, origin, input age, scenario and precipitation window. It does not calculate filling percentages, thresholds for low/critical storage, drought probabilities or service interruptions. The direction comes from the numeric scenario difference, never from assuming P75 is positive or P25 is dry. Household conservation actions remain useful regardless of the scenario.

The independent weather context shows `weatherPeriodStart`, `weatherPeriodEnd` and `weatherRetrievedAt`. It does not relabel current weather as a forecast issued at a historical slider date. `weatherIssuedAt` is unknown for the stored Open-Meteo response. Missing rainfall remains missing; a zero model total does not diagnose drought.

The advice stops using rainfall as upcoming when retrieval is at least five days old, **any day of the saved seven-day window is in the past**, dates are missing/invalid/reversed, or retrieval age cannot be verified (including a future retrieval timestamp). The forecast state supplies one saved total, not daily values for a rolling window; the app cannot subtract past rainfall or shift its dates. These are conservative interface refresh rules, not a scientific skill threshold. Age uses elapsed time, while the daily window uses the forecast's `America/Mexico_City` calendar, independently of the historical exploration date. Unknown rain stays unavailable, and the short agricultural view says a current forecast is needed.

## Foundation

- [CONAGUA household guide](https://www.conagua.gob.mx/CONAGUA07/contenido/documentos/Recomendaciones%20para%20ahorrar%20el%20agua.pdf): maintenance, efficient household use and garden watering according to need.
- [SADM Programas, leak section](https://express.sadm.gob.mx/SADM/index.jsp?id_html=programas): investigate unusual household consumption and inspect possible interior leaks. The app does not quote financial-program conditions.
- [FAO 56, chapter 8](https://www.fao.org/4/x0490e/x0490e0e.htm): consider soil water balance, roots and crop water demand when planning irrigation.
- [FAO effective rainfall](https://www.fao.org/4/x5560e/x5560e04.htm): distinguish precipitation from water available to crops.
- [Open-Meteo API](https://open-meteo.com/en/docs): the weather context is a dated numerical forecast, with provenance in the forecast artifact.
- [FAO small-scale irrigation, chapter 4](https://www.fao.org/4/W3094E/w3094e05.htm): inspect drip lines/emitters and compare discharge and application uniformity; match irrigation to crop stage and weather. Guidance is conditional on using the relevant irrigation system.
- [FAO 56, chapter 10](https://www.fao.org/4/x0490e/x0490e0g.htm): compatible mulch and crop residues can reduce soil evaporation, with effects dependent on material and coverage. No universal saving percentage is adopted.
- [Agricultura: Agua que alimenta](https://www.gob.mx/agricultura/articulos/agua-que-alimenta-cuidar-el-recurso-es-cuidar-nuestras-cosechas?idiom=es): inspect leaks, consider crop needs and cooler irrigation hours. The official article's indexed text was checked; direct retrieval returned HTTP 403, so no full-page or visual inspection is claimed.

The exact inspected sections, source dates and scope are recorded in `/data/advisory/sources.json`. Each visible action links its foundation. The rule connecting a general practice to a selected scenario is AQUA PULSE's interpretation; the source did not issue personalized instructions.

## Rules and limits

Citizens receive household-loss review or general efficient-use actions, garden/rain context, and consumption/meter checks. Farmers see one main recommendation and exactly two short actions:

| Input | Practical response |
| --- | --- |
| Scenario lowers reserves | Prioritize losses; inspect pipe joints and connections if the system uses them. |
| Scenario raises or holds reserves | Maintain efficiency; if using drip, compare emitter discharge to detect uneven application. |
| Rain in a verified future window | Check actual rainfall and soil moisture before rescheduling according to crop and system. |
| Zero rain in that window | For sprinklers, prefer cooler hours only if crop and system allow it; a zero total does not diagnose drought. |
| Rain missing or window partly/fully past | Obtain an updated forecast and inspect soil moisture before changing irrigation. |

“Ver más consejos” adds leak/emitter checks, conditional scheduling and suitable mulch/residue cover with their rationale and sources. An increase in hypothetical reservoir storage is not a water allocation. The application does not prescribe irrigation doses, chemical maintenance or fixed schedules, promise a savings percentage, or automatically cancel irrigation based on forecast rain.

Tests cover changing profiles and scenarios, source coverage, negative P75 scenarios, missing/zero rain, partly elapsed windows, invalid dates, future retrieval timestamps, historical-mode recency, concise actionable advice and UI updates. These are rule/DOM checks, not agronomic validation or visual browser testing.
