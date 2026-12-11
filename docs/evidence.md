# La Boca • Evidence and reproducibility

The [Sentinel-1 index](../public/data/sar/index.json) and [storage archive](../public/data/hydrology/storage.json) measure different quantities. Each CSV row retains the original measurement, unit, precision, quality and source URL. The JSON additionally carries the observation and source records, full processing metadata, image paths and any paired optical context. Paths beginning with `/data/` resolve under `public/` in this repository.

## Read the three dates

| Sentinel-1 acquisition (UTC) | Candidate area, km² | Published storage available at the cutoff, hm³ | Sentinel-2 context (UTC) |
| --- | ---: | --- | --- |
| 9 Jan 2022 | 2.3294 | 13.81 on 9 Jan | 9 Jan |
| 20 Jul 2022 | 0.7454 | 3.2 in June, day unspecified | 18 Jul |
| 17 Nov 2022 | 3.6811 | 27.8 in September, day unspecified, official estimate | 15 Nov, partly cloudy |

`storageRelation` records how dates align. The dashboard uses the last available storage period ending by the radar acquisition. A monthly report sorts at month-end and retains its original `YYYY-MM` date. The July report does not enter the July 20 comparison because its measurement day is unknown. The [2022 statistical annex, p. 152](https://www.nl.gob.mx/sites/default/files/migrate-files/nuevo_informe_-_anexo_estadistico_2022.pdf) was transcribed from indexed text. The archived source records the blocked PDF retrieval. Even a matching calendar day gives no assurance of simultaneous measurement.

Use `radar.value` for analysis. A failed classification has JSON value `null` and an empty CSV value. Any candidate area still present in the original metadata is a diagnostic only. Area alone cannot determine volume. Interpreting the difference between two radar acquisitions also requires attention to season, platform, shoreline mixing, radar shadow and disconnected pools.

## Repeat the July measurement

The [source product](https://planetarycomputer.microsoft.com/api/stac/v1/collections/sentinel-1-rtc/items/S1A_IW_GRDH_1SDV_20220720T004215_20220720T004240_044177_0545E1_rtc) is a terrain-corrected Sentinel-1A acquisition on relative orbit 5. The [stored metadata](../public/data/sar/la-boca-s1-2022-07-20/metadata.json) identifies the VV input, its checksum, the exact projected window and the classifier revision. The following command reads a bounded window from the provider with temporary in-memory access. It uses the archived study boundary and leaves project data unchanged. Run from the repository root with `uv` and internet access.

```sh
uv run --no-project --python 3.13 --with-requirements processing/sar/requirements-lock.txt python -B - <<'PY'
import hashlib, json, requests, rasterio, sys
from rasterio.features import geometry_mask
from rasterio.warp import transform_geom
from rasterio.windows import Window
from rasterio.transform import Affine
from pathlib import Path
sys.path.insert(0,'processing/sar')
from water import classify_water
m=json.load(open('public/data/sar/la-boca-s1-2022-07-20/metadata.json'))
code = Path('processing/sar/water.py').read_text(encoding='utf-8').encode('utf-8')
assert hashlib.sha256(code).hexdigest() == m['codeSha256']
feature=json.load(open('public/data/sar/aoi/la-boca.geojson'))['features'][0]['geometry']
aoi=transform_geom('EPSG:4326',m['spatial']['crs'],feature)
def query(url,params=None):
    result=requests.get(url,params=params, timeout=30)
    assert result.status_code==200,result.status_code
    return result.json()
item=query(m['sourceItemUrl'])
assert item['properties']['datetime']==m['sourceProperties']['datetime']
asset=item['assets']['vv']
assert asset['file:checksum']==m['sourceFileChecksums']['vv']
signed=query('https://planetarycomputer.microsoft.com/api/sas/v1/sign',{'href':asset['href']})['href']
t=Affine(*m['spatial']['transform'])
h,w=m['spatial']['shape']
try:
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_TIMEOUT='30'):
        with rasterio.open(signed) as src:
            assert str(src.crs)==m['spatial']['crs']
            row,col=src.index(t.c,t.f)
            window=Window(col,row,w,h)
            assert src.window_transform(window)==t
            power=src.read(1,window=window)
            nodata=src.nodata
except Exception as e:
    print("Window read failed", type(e).__name__)
    raise SystemExit(1)
eligible=geometry_mask([aoi],out_shape=(h,w),transform=t,invert=True)
mask,valid,db,stats=classify_water(power,eligible,abs(t.a),nodata)
area=mask.sum()*abs(t.a*t.e-t.b*t.d)/1e6
print(item['id'],power.shape,stats['retainedPixelCount'],area)
assert area==m['waterAreaKm2']
assert stats['validPixelCount']==m['algorithm']['validPixelCount']
assert stats['retainedPixelCount']==m['algorithm']['retainedPixelCount']
assert abs(stats['thresholdDb']-m['algorithm']['thresholdDb'])<1e-5
PY
```

The December 11, 2026 replay matched the original VV asset checksum field, 523 × 331 window, 54,829 valid pixels in the study area, −12.23240852355957 dB threshold and 7,454 retained pixels. The projected grid uses 100 m² per cell, giving 0.7454 km². The sensor's native resolution is approximately 20 × 22 m. The [algorithm](../processing/sar/water.py) retained only the largest connected candidate pool and omitted 8,987 disconnected candidate pixels. Measuring the simplified display polygon can yield a different result.

This reproduces the computation. Scientific accuracy still needs separate assessment. The July [optical diagnostic](../public/data/sar/la-boca-s1-2022-07-20/optical-crosscheck.json) compares automated classifications acquired about 31 hours apart. Their intersection over union was 0.647 on the clear reference grid. The project chose its connected-pool rule after inspecting optical agreement, so those same images cannot serve as held-out validation.

## Rebuild the optical context

```sh
uv run --no-project --python 3.13 --with-requirements processing/sar/requirements-lock.txt python processing/context/la_boca_2022.py
node --test tests/evidence.test.mjs
```

The [display index](../public/data/optical/index.json) links each crop to the archived cross-check and the original Earth Search item. The script fetches the true-colour and scene classification windows of the same Sentinel-2B product. It reprojects RGB to a 1000 × 700 north-up EPSG:4326 grid by bilinear interpolation. Scene classification uses nearest-neighbour sampling at half that grid size. The screen requires at least 99% valid RGB coverage and 90% SCL classes 4, 5 or 6. Visual review found clouds in November even though the classification passed. The image retains those clouds and the index flags the limitation. The RGB crops provide visual context only.

Contains modified Copernicus Sentinel data (2022) via Microsoft Planetary Computer and Element 84 Earth Search. See [dataset notices](../DATA_LICENSES.md).
