# AquaPulse bilingual reservoir explorer

Start with Node 24 and `npm ci`, then `npm start`. The [English explorer](http://127.0.0.1:4173/?lang=en) and [Spanish explorer](http://127.0.0.1:4173/?lang=es) share the same data. The URL records the language, reservoir, radar day, comparison day, automatic or pinned baseline, view, divider, outline visibility, context topic and demand assumption. The copy button provides a URL on the current host. Opening a localhost link requires the app on that machine. Learner drafts, zoom, live refreshes and temporary threshold trials remain local. The [full observatory](http://127.0.0.1:4173/aqua.html) retains the Spanish city, aquifer, climate, storage, scenario and action modules. The [original NISAR catalog](http://127.0.0.1:4173/index.html) remains separate.

## Explore

Start on July 20, 2022 at La Boca. Compare the cyan estimate with the dashed outline from January 9. Drag the divider or use its arrow keys. Switch off Swipe to overlay the two outlines on one background. Click either date in the legend to hide its overlay. Switch to radar to see the underlying image. The optical background has its own date. La Boca has three paired 2022 optical scenes. Elsewhere the dated 2026 context stays fixed, even for historical radar. The gridded margin marks the edge of a local crop.

Use the arrow keys or Home and End on the timeline. Each point represents an actual radar pass. Spacing is by observation index, with no interpolation. The comparison defaults to the prior pass. Selecting an earlier date manually keeps it as the baseline while it precedes the new selection. Estimates from different satellite platforms or failed classifications do not produce a percentage change.

**Below the map** compare the [regional rainfall windows](nasa-products.md) with the same three estimates. Demand combines explicit household assumptions with the municipal census. Groundwater shows a different administrative unit. Scenarios hold the last observed volume constant to 30 days after the selection and disclose its age. A newer official estimate can appear on the main card without entering this scenario.

## Learn

Start by predicting November relative to January. Ask learners which of the three dates shows the smallest connected pool. The guide uses a common scale for the outlines. Switch to radar or true color to inspect the separate image dates. End by writing a conclusion and applying the reasoning to another reservoir. See [the assessment protocol](classroom.md). Ask which number would describe the volume and why a failed classification at Cerro Prieto leaves a gap. At La Boca the July estimate is about 68% smaller than in January. That percentage applies only to estimated surface area. The latest official volume available at the July 20 cutoff is a June record whose day is unknown.

## Research

Open Research to download source-linked CSV rows or a JSON record with processing details. The TXT citation includes product identifiers, quality and source links. Open the threshold experiment for projected GeoTIFFs and optical agreement. Follow the [three-date replay](replay.md) or [July walkthrough](evidence.md) to reproduce the 7,454 retained July pixels. For each La Boca pass in 2022 the NASA panel lists Landsat tiles within three days of the radar pass. Use Refresh to query NASA CMR. A separate JSON download preserves the displayed catalog result, retrieval time and request URL. See [NASA query verification](nasa.md). Tile-level cloud cover cannot establish a clear view at the reservoir.

## Repeat the checks

```sh
npm test
npm run build
uv run --no-project --python 3.13 --with-requirements processing/sar/requirements-lock.txt python -m unittest discover -s tests -p '*_test.py'
npm install --prefix .cache/browser-tools playwright@1.66.0 axe-core@4.14.1
node scripts/verify-explorer.mjs
node scripts/verify-reliability.mjs --live
# Keep npm start running on 4173 for the remaining scripts.
node scripts/verify-observatory-accessibility.mjs
node scripts/capture-inquiry.mjs
AQUA_URL=http://127.0.0.1:4173/aqua.html node scripts/verify-ux-redesign.mjs
AQUA_URL=http://127.0.0.1:4173/aqua.html node scripts/verify-groundwater.mjs
```

The browser scripts need locally installed Chrome. Omit `--live` to skip actual NASA requests. The explorer suites run their own server and write results to `artifacts/inquiry`. The capture script replaces only the after images and rainfall panel. The two Spanish observatory scripts write to `artifacts/ux-final` and `artifacts/groundwater` by default. See [test scope, evidence and limitations](inquiry.md).

The El Cuchillo context manifest retains the previous Windows CRLF checksum alongside the checksum of the tracked LF source file. The original scene and imagery are unchanged.
