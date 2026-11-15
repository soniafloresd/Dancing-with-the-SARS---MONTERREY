# AQUA PULSE — UX and map rescue

Authorized implementation, 15 November 2026. Preserve Node, JavaScript, Leaflet, existing catalog, data and history. Baseline: f97109f; recoverable branch backup/aqua-before-ux-rescue-20261115.

## Contracts and ownership

- Root: aqua.mjs integration, controller regressions, verification, Git, evidence docs.
- Design Director (historical_sar_plan): aqua.html and aqua-rescue.css; preserve existing IDs, add citizen-facing hierarchy and responsive basic/advanced experience.
- Geospatial Debugger (frontend): aqua-map.mjs and aqua-map tests; image lifecycle, generation-safe switching, load/error/retry, map layer ordering.
- Data Visualization Engineer (planning_audit): aqua-multivariable modules/CSS/tests; one chart, max four selected series, presets, clear missing coverage and compatible units.

## Acceptance

1. The main map displays satellite context and georeferenced water polygons. The gray source radar raster is accessible in a separate preview, never enabled over the main map by default or its preview control.
2. Urban image states distinguish loading, ready, unavailable and error; retry is functional. Canceled/stale image events cannot change the current selection. Held epochs retain their real dates. Urban area never represents industry.
3. The main multivariable plot is one SVG; default water/rain uses a useful actual period (2022). Missing series are reported compactly, without empty subplots. Original units are retained in tooltips; incompatible series use explicit normalization or unit selection.
4. Four citizen questions organize navigation. A dated storage KPI, three reservoir shortcuts, clear timeline and map lead the page. Basic/advanced toggling works and retains dates/quality notices.
5. Preserve scientific features, data, nulls, gaps, source links, NISAR maturity and experimental labels. No reconstruction from arbitrary polygon scaling.
6. Run existing tests, add regressions, build and verify real browser at desktop/mobile with before/after screenshots, network/console and image checks. If the native bridge fails, request specific authorization for an isolated browser alternative and continue independent work.
7. Inspect changed files and publish descriptive commits to spaceapps/main without force push after tests pass.

## Visual direction

Map first, concise Spanish, dark navy/cyan/emerald, clear typographic hierarchy, visible keyboard focus and touch-sized controls. Put method detail in disclosure sections; retain meaningful caveats near evidence. Avoid decorative dashboards and multiple empty charts.

## Initial diagnosis

The main map currently enables layer-radar by default and places full rectangular SAR image overlays at z-index 370/371 above optical context. This is a presentation issue, not evidence that water geometry is wrong. Urban image handling clears old layers before replacement loads, reports only generic errors and records a cache key even after a load failure. Browser capture/input currently reports unavailable geometry; native browser provider is unavailable.
