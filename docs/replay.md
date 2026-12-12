# How much did La Boca change in 2022?

**English** · In all five sensitivity tests, July had the smallest water area estimate and November the largest. The published radar algorithm gives a **68% drop in estimated surface area** from January to July. Raising the detection threshold by 1 dB on both dates gives a 29% drop. The direction is more robust than the size. The measurements cannot tell us how much water the reservoir lost in cubic metres.

**Español** · Julio presentó la menor superficie estimada y noviembre la mayor en las cinco pruebas de sensibilidad. El algoritmo publicado estima que la superficie del cuerpo principal disminuyó **68% de enero a julio**. Al subir el umbral 1 dB en ambas fechas, la disminución estimada fue de 29%. Hay más evidencia sobre la dirección del cambio que sobre su magnitud. Para conocer el volumen almacenado se necesitan registros independientes en hm³.

## Reproduce the three measurements

The [replay packet](../public/data/diagnostics/la-boca-2022.json) contains exact UTC times, product links, input hashes, diagnostics and GeoTIFF digests. The [replay code](../processing/replay/la_boca.py) reads only the required source windows. Run these commands from the repository root with [uv](https://docs.astral.sh/uv/). The first command verifies the saved outputs without connecting to data providers. The second reads live source pixels without changing the saved outputs.

```sh
uv run --no-project --python 3.13 --with-requirements processing/sar/requirements-lock.txt python -m unittest discover -s tests -p 'replay_test.py' -v
uv run --no-project --python 3.13 --with-requirements processing/sar/requirements-lock.txt python -B processing/replay/la_boca.py
```

The publication run and a second, read-only run on December 11, 2026 (Mexico City time) matched every retained pixel, source-window hash, optical check and sensitivity result. For a new publication, add `--publish` to the second command. It replaces the three derived GeoTIFFs and replay JSON after all three scenes have processed. It leaves the historical SAR archive untouched. Review any byte changes against downstream references, including the HLS cross-check.

| Acquisition UTC | VV threshold (dB) | Retained cells | Area (km²) | Binary mask |
|---|---:|---:|---:|---|
| [Jan 9](../public/data/sar/la-boca-s1-2022-01-09/metadata.json) | −13.973 | 23,294 | 2.3294 | [GeoTIFF](../public/data/diagnostics/la-boca-s1-2022-01-09.tif) |
| [Jul 20](../public/data/sar/la-boca-s1-2022-07-20/metadata.json) | −12.232 | 7,454 | 0.7454 | [GeoTIFF](../public/data/diagnostics/la-boca-s1-2022-07-20.tif) |
| [Nov 17](../public/data/sar/la-boca-s1-2022-11-17/metadata.json) | −12.480 | 36,811 | 3.6811 | [GeoTIFF](../public/data/diagnostics/la-boca-s1-2022-11-17.tif) |

1. Check the [classifier](../processing/sar/water.py) digest and compare the remote Planetary Computer STAC item, timestamp, VV asset URL and provider checksum field with the archived record. The provider checksum covers the whole asset. The separate local SHA-256 covers the fetched 523 × 331 VV window as row-major, little-endian float32 values. Temporary access URLs stay in memory.
2. Match the original affine transform in WGS 84 / UTM zone 14N (EPSG:32614). Clip analysis to the archived [JRC-derived study envelope](../public/data/sar/aoi/la-boca.geojson). This is a buffered historical water extent. It allows a consistent retrospective comparison but cannot represent knowledge available at the time of the 2022 drought.
3. Recompute terrain-corrected Sentinel-1A VV power classification using the unchanged Edge-Otsu code, statistics and quality gate. The processing includes a 3 × 3 median, a 150 m edge zone, a nine-cell minimum and the largest four-connected pool. Accept the replay only if the threshold matches within 0.00001 dB and the valid, candidate and retained counts match exactly.
4. In QGIS, count cells equal to **1** (retained) in each mask. Multiply by 100 m², then divide by 1,000,000 for km². Code **0** means another valid cell inside the study envelope, including omitted pools. Code **255** is NoData. Each scene has 54,829 eligible cells. Sensor resolution is about 20 × 22 m on a 10 m grid. Four decimal places let researchers trace pixel counts and do not indicate shoreline accuracy.

## Stress tests on the original radar windows

Each test changes a single choice while holding the study boundary and other decisions fixed. Values are in km². The threshold tests apply the same offset to each date's independently estimated threshold. The no-median case uses unsmoothed power. The 20 m case averages filtered power in aligned 2 × 2 blocks and repeats each mean over the original cells before thresholding. This tests spatial averaging while preserving the cell-count rule. The all-pools column keeps every component passing the nine-cell sieve and changes the definition of the measured area.

| Date | −1 dB | +1 dB | No median | 20 m averages | All pools |
|---|---:|---:|---:|---:|---:|
| Jan 9 | 2.2558 | 2.4014 | 2.3255 | 2.2984 | 2.4985 |
| Jul 20 | 0.6375 | 1.7135 | 0.7406 | 0.7116 | 1.6441 |
| Nov 17 | 3.4322 | 3.8378 | 3.6204 | 3.6430 | 3.7011 |

The classifier excluded 8,987 disconnected candidate pixels in July. Counting all qualifying pools more than doubles that month's estimate. The January–July decrease changes from 71.7% at −1 dB to 28.6% at +1 dB. These deliberately chosen perturbations test fragility. They have no sampling distribution and give no confidence interval. The three images alone cannot resolve the effects of precipitation, releases, inflows or withdrawals. The [storage records](evidence.md) use separate measurement dates.

## Additional optical comparison

The original study adjusted the connected-pool rule after inspecting Sentinel-2B scene-classification (SCL) maps. To reduce that reuse, this replay keeps the radar algorithm fixed and searches [Earth Search](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a) for separate Sentinel-2A tile 14RLP images within seven days. It takes the nearest scene that passes both 90% clear and 90% usable coverage within the eligible study area. Selection never uses the overlap score. November 20 was nearer but only 0.13% of the area passed the SCL screen.

The [Copernicus processing description](https://sentiwiki.copernicus.eu/web/s2-processing) and [Sentinel-2 L2A band specifications](https://docs.sentinel-hub.com/api/latest/data/sentinel-2-l2a/) explain SCL and band resolution. Keep SCL classes 4, 5 and 6. Copy each 20 m label to its four 10 m children. Compare positive, valid green (B03) and near-infrared (B08) samples on the exact radar grid. After checking that both bands have a common positive scale and the same offset, mark green greater than near infrared as a candidate. This uses the numerator of [McFeeters’ water index](https://custom-scripts.sentinel-hub.com/custom-scripts/sentinel-2/ndwi/). It avoids interpreting an index magnitude and can still confuse land or shadows with water.

| Radar | Separate Sentinel-2A image | Optical minus radar (h) | Usable | IoU | Precision | Recall | F1 |
|---|---|---:|---:|---:|---:|---:|---:|
| Jan 9 | [Jan 4](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2A_14RLP_20220104_0_L2A) | −103.26 | 96.60% | 0.891 | 0.978 | 0.909 | 0.942 |
| Jul 20 | [Jul 23](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2A_14RLP_20220723_0_L2A) | +88.74 | 95.70% | 0.644 | 0.727 | 0.850 | 0.783 |
| Nov 17 | [Nov 10](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2A_14RLP_20221110_0_L2A) | −151.26 | 100% | 0.916 | 0.956 | 0.956 | 0.956 |

Use optical as the comparator. TP counts cells both mark as water, FP radar-only and FN optical-only. IoU = TP / (TP + FP + FN), precision = TP / (TP + FP), recall = TP / (TP + FN), and F1 = 2TP / (2TP + FP + FN). July has 2,030 radar-only and 954 optical-only cells. A separate [NASA HLS Landsat 9 check](../public/data/nasa/hls-july.json) at 30 m yielded IoU 0.535 on its usable subset. Different dates, spatial support, screens and thresholds limit direct comparison of those scores.

**Limits.** These additional scenes were kept separate from this radar fit, but we have no survey shoreline and no independent researcher replication. An automated comparator can make its own errors. The [OPERA Sentinel-1 guide](https://d2pn8kiwq2w21t.cloudfront.net/documents/9_-_OPERA_DSWx-S1_Product_Introduction.pdf#page=6) describes wind-related backscatter. Wind can brighten water and radar shadow can darken land. Here there is no collocated wind observation or terrain-shadow mask to assign a cause to mismatches. An optical cloud-shadow label cannot substitute for a radar shadow model. The November 15 RGB scene shows clouds despite the automated screen. The comparison shifts in time by as much as 151 hours, so a real shoreline change could also explain differences.

## Why the old overlap score differs slightly

The archival `agreement` section preserves the original 20 m Sentinel-2B SCL class 6 comparison, including the exact acquisition and clear fraction. The `rerasterized` section checks the same source cells and rasterizes the unchanged, hash-verified, simplified display polygon again. The reference water counts and eligible totals matched, but the radar polygon counts differed.

| Radar date | Archived IoU | Replayed IoU | ±1 µm grid-origin probe | One-cell shift (20 m) |
|---|---:|---:|---:|---:|
| Jan 9 | 0.821 | 0.817 | 0.807–0.832 | 0.785–0.842 |
| Jul 20 | 0.647 | 0.639 | 0.625–0.668 | 0.579–0.672 |
| Nov 17 | 0.874 | 0.873 | 0.865–0.876 | 0.853–0.887 |

Many projected polygon edges lie on grid-cell centers. Moving the polygon rasterization grid by one micrometre in both axes, using all four sign combinations, spans each archival result. This is consistent with boundary tie handling or numerical rounding. It does not establish the exact historical cause. A second test shifts the predicted layer by one cell north, south, east or west against fixed optical labels. The table reports extrema, with no attempt to optimize alignment. Both checks explain why the original projected binary masks are preferable for area calculations.

For future validation, lock the model first, reserve separate sites and dates, and compare against independently delineated near-simultaneous field or high-resolution reference shorelines with positional uncertainty. See [dataset notices](../DATA_LICENSES.md). Contains modified Copernicus Sentinel data (2022).
