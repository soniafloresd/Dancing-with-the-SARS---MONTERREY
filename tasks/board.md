# AQUA PULSE delivery board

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
