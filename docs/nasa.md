# La Boca 2022 · NASA Earthdata

**ES** · ¿Hubo una observación óptica cerca de cada adquisición de radar? El buscador consulta los metadatos Landsat [HLSL30 v2.0](https://doi.org/10.5067/HLS/HLSL30.002) de NASA LP DAAC, con una rejilla de 30 m. El porcentaje de nubes corresponde a la tesela completa. Incluso con poca nubosidad, los píxeles de la presa pueden estar cubiertos o carecer de datos. La [comparación de julio](nasa-products.md) incluye bandas, calidad por píxel y desfase temporal. Enero y noviembre solo cuentan con metadatos de Landsat.

**EN** · Was there an optical observation close to each radar acquisition? This search uses NASA LP DAAC’s Landsat HLSL30 v2.0 metadata at 30 m spacing. Cloud cover describes a whole tile. Even a mostly clear tile can have clouds or missing data over the reservoir. The [July pixel comparison](nasa-products.md) checks reflectance, quality flags and time separation.

| Sentinel-1 UTC | Landsat UTC | Nubes / Clouds | CMR granule |
|---|---|---:|---|
| 2022-01-09 | 2022-01-11 | 99% | [G2402727542-LPCLOUD](https://cmr.earthdata.nasa.gov/search/concepts/G2402727542-LPCLOUD.umm_json) |
| 2022-07-20 | 2022-07-22 | 17% | [G2362303633-LPCLOUD](https://cmr.earthdata.nasa.gov/search/concepts/G2362303633-LPCLOUD.umm_json) |
| 2022-11-17 | 2022-11-19 | 99% | [G2550988985-LPCLOUD](https://cmr.earthdata.nasa.gov/search/concepts/G2550988985-LPCLOUD.umm_json) |

## Reproducibilidad / Reproduction

The [CMR granule search](https://cmr.earthdata.nasa.gov/search/site/docs/search/api.html) uses collection `C2021957657-LPCLOUD`, the La Boca reference point from `src/config.mjs` in longitude, latitude order, and the radar day plus three UTC calendar days on either side. This narrow window limits time separation while allowing a search on either side of the acquisition. [Repeat the July query](https://cmr.earthdata.nasa.gov/search/granules.json?collection_concept_id=C2021957657-LPCLOUD&point=-100.144444%2C25.432500&temporal=2022-07-17T00%3A00%3A00.000Z%2C2022-07-23T23%3A59%3A59.999Z&page_size=50).

On 2026-12-11 each query returned HTTP 200 and one hit. The linked UMM records matched the identifiers and acquisition start times. The published footprints contain the reference point. In addition to this catalog search, a [separate July pixel check](nasa-products.md) screened 5,870 eligible Landsat cells. The January and November tiles have no such analysis. Metadata queries require no key. [Scientific GeoTIFF downloads](https://hls.gsfc.nasa.gov/data-access-and-tools/) require Earthdata Login.

The interface reads [saved records](../public/data/nasa/la-boca-2022.json) first. A manual refresh queries CMR directly. A successful empty result remains empty. A failed or incomplete refresh shows the saved result with its retrieval date and a warning. No browser refresh changes the archive.

Run `node --test tests/nasa.test.mjs` locally without network access. To deliberately replace the saved metadata, run `node scripts/refresh-optical.mjs` with Node 24. The script requires complete responses for all three dates, checks each polygon against the reference point and writes only after all checks succeed. Review changes to the table and source records before publishing.
