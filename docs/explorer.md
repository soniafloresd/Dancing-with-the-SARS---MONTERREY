# AquaPulse bilingual reservoir explorer

Start with Node 24 and `npm ci`, then `npm start`. The [English explorer](http://127.0.0.1:4173/?lang=en) and [Spanish explorer](http://127.0.0.1:4173/?lang=es) share the same data. The URL records the language, reservoir, radar day, comparison day and view. The [full observatory](http://127.0.0.1:4173/aqua.html) retains the Spanish city, aquifer, climate, storage, scenario and action modules. The [original NISAR catalog](http://127.0.0.1:4173/index.html) remains separate.

## Explore

Start on July 20, 2022 at La Boca. Compare the cyan estimate with the dashed outline from January 9. Click either date in the legend to hide its overlay. Switch to radar to see the underlying image. The optical background has its own date. La Boca has three paired 2022 optical scenes. Elsewhere the dated 2026 context stays fixed, even for historical radar. The gridded margin marks the edge of a local crop.

Use the arrow keys or Home and End on the timeline. Each point represents an actual radar pass. Spacing is by observation index, with no interpolation. The comparison defaults to the prior pass. Selecting an earlier date manually keeps it as the baseline while it precedes the new selection. Estimates from different satellite platforms or failed classifications do not produce a percentage change.

## Learn

Ask learners which of the three dates shows the smallest connected pool. The guide uses a common map scale. Ask which number would describe the volume and why a failed classification at Cerro Prieto leaves a gap. At La Boca the July estimate is about 68% smaller than in January. That percentage applies only to estimated surface area. The latest official volume available at the July 20 cutoff is a June record whose day is unknown.

## Research

Open Research to download source-linked CSV rows or a JSON record with processing details. Follow the [July replay](evidence.md) to reproduce the 7,454 retained pixels. For each La Boca pass in 2022 the NASA panel lists Landsat tiles within three days of the radar pass. Use Refresh to query NASA CMR. A separate JSON download preserves the displayed catalog result, retrieval time and request URL. See [NASA query verification](nasa.md). Tile-level cloud cover cannot establish a clear view at the reservoir.

## Repeat the checks

```sh
npm test
npm run build
uv run --no-project --python 3.13 --with-requirements processing/sar/requirements-lock.txt python -m unittest discover -s tests -p '*_test.py'
npm install --prefix .cache/browser-tools playwright@1.66.0 axe-core@4.14.1
node scripts/verify-explorer.mjs
```

On December 11, 2026, Chrome with a fresh profile passed the integration script at 1440, 1024, 768, 390 and 320 CSS pixels. It exercised both languages, date controls, focus and Escape, comparison, map layers, all three lesson steps, JSON/CSV downloads, navigation back from the Spanish observatory, and an injected HTTP 503 on catalog refresh. The script checks for horizontal overflow and axe-core violations on the main screen, the guide steps, the research dialog and a missing-data view. The El Cuchillo context manifest retains the previous Windows CRLF checksum alongside the checksum of the tracked LF source file. The original scene and imagery are unchanged.

No participant study, assistive-technology session or independent field validation was conducted. For a classroom pilot, ask learners to explain area versus volume before the guide and again on a different reservoir afterward. Record whether each can identify the correct units, cite each observation date, and distinguish a rejected result from zero without prompting. Separately ask a researcher to recover the source product, reproduce the July computation and state what the optical comparison can establish.
