# Map recovery: radar context and GHSL loading

## Findings and scope

The radar PNGs are complete processed acquisition crops, not water-only images. The three inspected crops had 98.16–99.47% fully opaque pixels. Showing those images in the main map covers the satellite background with rectangular radar texture. The main view therefore uses satellite context plus the genuine GeoJSON water masks. The controller displays raw radar as a separate evidence image and passes `layers.radar: false` to the map. Legacy callers can explicitly enable one raw radar layer, but water and urban comparisons always suppress it.

All six actual GHSL epochs (1975, 1980, 1985, 1990, 1995 and 2020) returned HTTP 200 as `image/webp` from the local server. Their response hashes matched the local artifacts. They are 1000 × 925 RGBA images, with 66.78–88.51% fully transparent pixels, and share the published study bounds `[[25.5, -100.6], [26.0, -100.0]]`. Their individual sizes range from 77,448 to 197,224 bytes. The problem was the layer lifecycle: the previous implementation treated a requested URL as cached before observing a successful image load, and did not recover after an error.

The new lifecycle never marks an epoch ready until the image loads with nonzero natural dimensions. It validates bounds and URL, hides undecoded images, retains matching decoded assets, and invalidates changed dates, URLs or bounds. An obsolete image cannot report readiness for a newer selection. The layer retains its real source date when the requested calendar date lies between epochs; no future image fills missing history.

A real-browser sequence exposed a second lifecycle error: calling `image.off()` before removing an overlay deleted Leaflet's internal `remove` listener. The detached overlay consequently remained subscribed to map zoom/viewreset and threw `latLngToLayerPoint` on a null map when navigating to Monterrey. Removal now happens before clearing local listeners, allowing Leaflet to unsubscribe correctly. A regression reproduced the same exception before the fix and passes after it. The isolated Chrome sequence also finishes with GHSL visible and ready, without that page error. Zoom animations remain enabled.

## Extended El Cuchillo context

The original Sentinel-2 context cropped the reservoir's southern extent. `processing/context/extend_cuchillo.py` creates a larger true-colour crop from the same `S2C_T14RMP_20260920T171743_L2A` scene, acquired **2026-09-20T17:26:43.151000Z**, using the existing public TCI and SCL URLs. It does not edit the SAR mask or scientific observations. The new north-up EPSG:4326 bounds `[[25.47, -99.48], [25.80, -99.19]]` contain every published El Cuchillo SAR crop.

The 951 × 1200 RGBA WebP is 337,934 bytes, with 99.9999% valid coverage and 98.5587% clear SCL coverage. Visual inspection confirms the full reservoir and its southern surroundings, with small peripheral clouds. Local HTTP returns 200 `image/webp` and the same SHA-256 as the saved image. The new image, metadata and standalone descriptor live in `public/data/context/`; the metadata records the exact source URLs, original scene/date, bounds, transform and output hash. Both urban manifests now reference the larger crop. The original image and metadata remain unchanged, and a Python regression checks their preserved provenance alongside the new coverage, dimensions, alpha and hash.

## Compatible map interface

`createAquaMap(element, options)` accepts optional `options.onLayerStatus(event)`:

```js
{
  layer: 'urban',
  status: 'loading' | 'ready' | 'error' | 'unavailable' | 'disabled',
  message: 'Human-readable Spanish status',
  date: '2020',             // actual displayed epoch, or null
  beforeDate: '1975',       // actual comparison epoch, or null
  requestedDate: '2022',
  requestedBeforeDate: '1975',
  generation: 3,
  attempt: 1,
  automaticRetry: false,
  reason: null
}
```

For urban comparisons, readiness requires both images. A failed side reports an error while a successfully decoded side remains cached. Failure reasons are `load_timeout`, `image_error`, `empty_image`, `invalid_bounds`, or `invalid_url`. The image deadline is 12 seconds. Two automatic retries follow transient failures, after 650 and 1300 milliseconds; invalid metadata does not retry automatically. A retry adds a query parameter to bypass a failed browser image cache without changing the source metadata URL. The local server was also checked with that retry query: HTTP 200 and an identical file hash.

`map.retryLayer('urban')` reloads pending or failed urban images while preserving ready images, and returns whether a retry began. It resets the automatic retry allowance. Other layer names, a disabled layer, or a fully ready layer return false. Selection changes, disabling and destruction cancel obsolete work. If the callback is absent, an exhausted failure still calls the existing `onError` fallback.

`focus(reservoirId)` now fits the selected date's authentic SAR crop bounds, with the reservoir's static Sentinel-2 crop and original search bbox as successive fallbacks. Call it after `update` to use current evidence. This changes the camera only; it does not edit image bounds, masks, measurements or source geometry. A quarter-level zoom snap avoids excess whitespace caused by integer zoom rounding. The Monterrey focus still uses the fixed GHSL study rectangle.

## Verification and limits

`node --test tests/aqua-map.test.mjs` passes six tests using the actual Leaflet library, actual project data and jsdom. They cover water/NISAR/urban isolation; persistent SVG renderers; default radar suppression; actual camera bounds and fallbacks; rapid epoch changes; late image events; actual-epoch reuse; disabled/unavailable states; timeouts and automatic/manual retries; aggregate comparison loading; recovery from invalid bounds or URL metadata; and correct detachment of zoom listeners after replacement or retry. Image completion and failure events are controlled at the DOM boundary so network races are reproducible.

The jsdom tests and CLI raster/HTTP checks do not establish browser visual layout or geographic alignment by screenshot. Root performs the full independent browser review. The additional isolated Chrome reproduction verifies the specific navigation failure described above. No new basemap provider was introduced; the only added image is a larger context crop from the existing dated Sentinel-2 source.
