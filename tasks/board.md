# AQUA PULSE delivery board

## UX and map rescue — 15 November 2026

Baseline f97109f preserved on backup/aqua-before-ux-rescue-20261115. Root coordinates integration and Git; three independent native workers share four total slots. Existing scientific records and original demo remain available.

| Component | Owner | Status / evidence |
|---|---|---|
| Citizen experience and responsive design | Design Director / historical_sar_plan | Integrated: four questions, basic/advanced controls, dated storage, compact mobile cards, original radar in a separate disclosure. aqua.html, aqua-rescue.css; README/demo documentation. |
| Leaflet and urban loading | Geospatial Debugger / frontend | Integrated: transparent water geometry, six authentic GHSL epochs with load/error/retry and stale-response protection. Real browser discovered retired overlays receiving zoom events; remove-before-off order fixes Leaflet cleanup. Six map regressions pass. |
| Single multivariable chart | Data Visualization Engineer / planning_audit | Integrated: water/rain default in 2022, three presets, up to four series, compatible raw axis, normalized view and original-value inspector. Twelve module tests pass. |
| Integration and evidence | root | Calendar retains water/city context, original radar never covers map, all three reservoirs verified. Chrome isolated profile authorized by user; desktop and mobile screenshots captured before/after. |
| Independent QA | planning_audit + root | Delayed secondary radar load after selecting 1975 reproduced, fixed and regression passed; returning to 2022/2026 recovers the actual dated PNG. |
| El Cuchillo optical context | frontend + root | Expanded crop from the same 20 September 2026 scene covers all authentic SAR bounds. Original image retained; new 338 KB image has source, metadata and SHA-256. Scientific observations unchanged. |
| Final verification and publication | root | 94 Node and 27 Python tests plus build passed. Chrome matrix passed after final changes: dates, six urban epochs, rapid changes, zoom, manual recovery after three injected HTTP503 failures, chart selection, five widths without document overflow. Published safely to spaceapps/main as 8d72cf3aedce66841854e98495bfec430eac1e03; remote hash verified, no force push. |

Evidence: artifacts/ux-rescue/browser-report.json, scripts/verify-ux-rescue.mjs, docs/ux-rescue-validation.md. The only console/network failures in the successful matrix were deliberately injected recovery checks. Native screenshot failure from the earlier iteration is superseded by this authorized isolated-browser verification. No external deployment performed.

## Iteration 2 — authorized 15 November 2026

Delivered locally and published as be79d0e (source evidence) and d44a3fb (calendar, charts, scenarios and advice). Automated verification: 80 Node tests, 26 Python tests and production build passed. The original demo and history remain available. Native Chrome accessibility confirms 2025 synchronization; screenshots still time out, so desktop/mobile appearance is not certified. Remaining source limits and the explicitly preserved V1 backup are documented in docs/iteration2-validation.md.

Checkpoint: baseline 2de23a6 preserved on backup/aqua-v1-before-iteration2-20261115; 51 Node baseline tests passed. Root owns integration and Git. Four native slots total (root + three workers).

| Module / role | Owner | Status | Ownership / evidence |
|---|---|---|---|
| Global temporal state and map | root | integrated, tested | aqua.mjs, aqua-temporal.mjs, aqua-map.mjs, aqua.html, iteration2 CSS |
| SAR scientist | historical_sar_plan | done: 30 observations, 24 experimental / 6 rejected | processing/sar/, public/data/sar/, tests/sar* |
| Urban / geospatial / chart UX | frontend | done: 6 authentic epochs, comparison and chart tests pass | processing/urban/, public/data/urban/, aqua-chart.mjs/CSS, hydrology-chart tests |
| Forecast scientist | planning_audit | done: persistence and historical scenarios; 123-record snapshot | processing/forecast/, public/data/forecast/, aqua-forecast.mjs/CSS, forecast tests |
| Water advisory | planning_audit, second wave | done: profiles and contextual rules, primary sources | aqua-advisory.mjs/CSS, public/data/advisory/, advisory tests/docs |
| Multivariable chart | root | done: original units, normalized, paired exploration | aqua-multivariable*.mjs/CSS, multivariable tests |
| Hydrological evidence | root | 123 observations, previous 87 unchanged | 2025 official annex, reported fill percentages, official-facts/build-storage |
| Scientific QA and browser | root + planning_audit | automated / scientific passed; visual blocked | 80 Node + 26 Python pass, build passes. Chrome AX confirms 2025 synchronization; native screenshot times out. No visual pass claimed. |

Confirmed causes: the prior radar archive only contained three 2022 dates; retaining its latest image was expected data behavior, not cache failure. The global selector only exposed actual records instead of every calendar year. Storage inspector retained a prior value when no exact matching record existed. New contract separates requested calendar date from source observation and reports held/missing/rejected data explicitly.

Do not reinterpret GHSL as industry, NISAR RGB as a water mask, or a change in stored volume as proportional spatial change. Keep unavailable Dynamic World/industrial data explicit. Model forecasts and advice are exploratory; weather context is independent unless calibrated.

Execution start: 2026-11-15 10:57 UTC / 04:57 America/Mexico_City.
CRITICAL DEADLINE: presentation 2026-11-15 12:00 America/Mexico_City (18:00 UTC). Map+first official chart before 07:30 local; SAR timeline and feasible GHSL before 09:00; integration/design before 10:00; freeze features 10:30 (16:30 UTC); tests, backup video, README and pitch 10:30–11:30. Predictor, annual expansion, DENUE and Dynamic World deferred from critical path.

| Task | Owner | Status | Evidence / files |
|---|---|---|---|
| Preserve demo + safely integrate/push remote | root | done | a9ebe03db43098944ee85193ddc9cea003cde834 published, both histories preserved, 23 tests passed |
| Shared data contracts | root | done | docs/DATA_CONTRACT.md |
| Actual SAR masks, three 2022 dates | SAR agent | done; v2 frozen | 9 real radar/mask products; 7 experimental candidate areas, 2 failed July classifications hidden; source pixels and v1 evidence preserved |
| NISAR official public browse | SAR agent + root | integrated and audited | 3 real NASA GIBS RGB crops; Oct30/Nov6 actual dates verified; validated source collection, visualization_only project quality; no numeric water metrics |
| Official storage chart | hydrology agent | implemented | 87 official records, 5 sources; accessible SVG/table, real dates, hm³, gaps and official estimates labeled |
| Satellite context + two GHSL epochs | urban agent | implemented | 4 true Sentinel-2 context crops, GHSL1975/2020 fixed rectangle; 7 geospatial tests passed |
| Premium map, master timeline, charts | root | implemented; automated tests pass | public/aqua.* + aqua-map/data/chart modules; original catalog preserved at /index.html; visual browser check pending activation |
| Scientific and regression audit | hydrology/QA agent + root | automated/scientific done; visual pending | 51 Node + 20 Python tests pass; real Leaflet DOM, units/gaps/source IDs/quality audited; Chrome window activation fails |
| Backup video + pitch + local bundle | urban/media agent + root | done | /backup.html, 114-second720p2.32MBMP4 actual-data walkthrough; 3min/90sec pitch and demo guide; Vercel build passes |
| Forecast | forecast wave | secondary | only after stable MVP |

Existing tests: 23/23 passed before implementation. Existing local demo responds at port 4173. No external deploy performed. GitHub push authorized to spaceapps/main; never force push.

Checkpoint 05:33 local: MVP published as dcc5d2972e0d938d851e7254de70160cc1e39cca. Final usability corrections verified: urban focus, keyboard focus, explicit monthly precision, readable mobile controls. DENUE processing fails closed until the mutable archive edition can be verified. Numeric NISAR processing still needs Earthdata authorization. No forecast, DENUE or Dynamic World is advertised as delivered. Vercel is configured but not deployed. Browser activation is the remaining verification blocker; no unsupported alternate UI automation is used.
