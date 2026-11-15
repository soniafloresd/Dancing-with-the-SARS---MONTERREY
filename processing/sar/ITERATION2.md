# SAR iteration 2 — actual acquisitions through November 2026

Completed 2026-11-15. The previous 2022 endpoint was the deliberately frozen MVP date selection, not the end of the satellite archive. This iteration appends 21 observations to the nine original observations. The index now has 30 real acquisitions across three reservoirs: 24 experimental measurements and six quality rejections with a null area.

## Published dates and candidate area

Values are square kilometres of the **dominant connected candidate open-water body**. They are not storage volume, annual averages, an official shoreline, or independently validated measurements. A dash is a rejected classification, never zero water.

| Acquisition | Cerro Prieto | La Boca | El Cuchillo |
| --- | ---: | ---: | ---: |
| 2015-11-18 | 26.1788 | 3.6736 | 116.2507 |
| 2018-07-17 | 15.4002 | 3.3490 | — |
| 2020-07-18 | 11.2834 | 3.2011 | — |
| 2022-01-09, preserved | 5.4105 | 2.3294 | 81.5227 |
| 2022-07-20, preserved | — | 0.7454 | — |
| 2022-11-17, preserved | 9.0830 | 3.6811 | 94.4452 |
| 2024-07-09 | — | 3.6906 | 106.7306 |
| 2025-07-16 | 23.1143 | 3.7692 | 104.1355 |
| 2026-07-18 | 22.8605 | 3.8470 | — |
| 2026-11-03 | 22.2979 | 3.8185 | 89.2227 |

The year/date selection is explicit and contains gaps. The November 2015 and November 2026 samples have different seasonal timing from July samples. Do not interpolate absent years or describe this table as an annual average series. Every measurement retains its full actual acquisition timestamp in `public/data/sar/index.json` and the provider's original STAC properties in its metadata sidecar.

## What changed

- Date selection accepts explicit years, case-insensitive platform identifiers and a latest-acquisition option. The nearest-July and latest rules select by date and complete scene footprint before classification, without inspecting resulting water areas.
- A reservoir-specific bounding polygon is used for catalog searches. Exact coverage of the detailed JRC-derived AOI is checked locally. This avoids both oversized shoreline queries and accidentally selecting a Cerro Prieto scene for a northern reservoir outside its coverage.
- The selected 2026 scenes are Sentinel-1D, relative orbit 5 ascending. Cerro Prieto occupies one source slice; La Boca and El Cuchillo occupy the adjacent slice from the same pass. Metadata confirms VV/VH, 10 m pixel spacing and 20 × 22 m nominal source resolution. Cross-platform quantitative equivalence with the Sentinel-1A baseline remains unvalidated and is explicitly flagged.
- The gamma0 conversion, source-derived AOI, classifier v2, dominant-component rule and quality cutoffs are unchanged. All new source windows have 100% valid AOI coverage. Weak-separation rejections remain public with null measurements and reviewable diagnostic files; their masks must not be rendered as accepted water.
- Optical checks support both current and legacy Element 84 Sentinel-2 L2A collections. Missing clear references produce no accuracy metrics. Finalization preserves unchanged original files and records diagnostic outcomes without promoting project quality.

## Checks and preservation

The three latest observations were compared with real Sentinel-2 SCL acquisitions on 2026-11-04, about 1.70 days after the radar acquisition. Clear eligible AOI fractions and overlap diagnostics are:

| Reservoir | Clear AOI fraction | IoU |
| --- | ---: | ---: |
| Cerro Prieto | 0.9731 | 0.9382 |
| La Boca | 0.9781 | 0.9203 |
| El Cuchillo | 0.9457 | 0.9052 |

SCL is an automated optical classification, not ground truth. These diagnostics do not establish operational accuracy, eliminate temporal change, or constitute a designed held-out validation study. Of all 30 observations, 20 have an eligible optical diagnostic and ten have `no_clear_reference`. All remain experimental or rejected. Radar-plus-contour inspection covered the nine new midyear observations and the three latest observations; diagnostic contact sheets are in the ignored processing cache.

The 16 SAR tests pass, including source/asset joins, units, null rejection behavior, invalid pixel exclusion, scene footprint selection, platform naming and latest-date selection. SHA-256 checks confirmed all 45 files in the original nine 2022 observation directories remain byte-identical. The original nine index observation objects also remain structurally identical. No original observation was reprocessed or removed.

## NISAR remains a separate visualization

A current read-only CMR check found the same latest validated GCOV catalog acquisitions already represented by the public GIBS browse artifacts: Cerro Prieto and El Cuchillo on 2026-10-30, La Boca on 2026-11-06. Their catalog concepts are `G4411850071-ASF`, `G4411845069-ASF` and `G4405883944-ASF`, respectively. Existing NISAR browse files and dates were preserved.

Those RGB browse products are visualization only. No new scientific NISAR covariance pixels were processed, no mask or area was inferred from RGB, and normal Earthdata authorization is still required for the bounded scientific-data workflow. See [NISAR access evidence](NISAR_ACCESS.md) and [reproduction commands](README.md).
