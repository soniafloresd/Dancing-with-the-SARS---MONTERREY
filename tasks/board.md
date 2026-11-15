# AQUA PULSE delivery board

Execution start: 2026-11-15 10:57 UTC / 04:57 America/Mexico_City.
First push cutoff: 11:17 UTC. Presentable MVP freeze: 18:00 UTC (hour 7); contingency hour 8. Reserve at least 2 hours for tests, rehearsal and backup video. Advanced forecast must not threaten this gate.

| Task | Owner | Status | Evidence / files |
|---|---|---|---|
| Preserve demo + safely integrate/push remote | root | in progress | backup/waterpulse-before-aqua-20261115; remote only initial README |
| Shared data contracts | root | done | docs/DATA_CONTRACT.md |
| Actual SAR masks and annual history | SAR agent | assigned | processing/sar, public/data/sar |
| Official storage + meteorology | hydrology agent | assigned | processing/hydrology, public/data/hydrology |
| Satellite context, GHSL, DENUE | urban agent | assigned | processing/urban, public/data/urban |
| Premium map, master timeline, charts | root then UI wave | queued | preserve original catalog as evidence view |
| Scientific and regression audit | QA wave | queued | authentic pixels, units, gaps, comparison |
| Backup video + pitch + local bundle | docs/media wave | queued | must precede local presentation |
| Forecast | forecast wave | secondary | only after stable MVP |

Existing tests: 23/23 passed before implementation. Existing local demo responds at port 4173. No external deploy performed. GitHub push authorized to spaceapps/main; never force push.
