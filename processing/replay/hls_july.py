"""Cross-sensor check against Landsat 9, using fixed NDWI and native HLS grid."""
import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / 'public'
NASA = PUBLIC / 'data/nasa'
OUT = NASA / 'hls-july.json'
DAY = '2022-07-20'
CRS = 'EPSG:32614'
PRODUCT = 'HLS.L30.T14RLP.2022203T171018.v2.0'
STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1/collections/hls2-l30/items/' + PRODUCT


session = requests.Session()
session.mount('https://', HTTPAdapter(max_retries=Retry(
    total=2, backoff_factor=1, status_forcelist=(429, 500, 502, 503, 504))))


def require(ok, message):
    if not ok:
        raise ValueError(message)


def get(url, **kwargs):
    response = session.get(url, timeout=30, **kwargs)
    response.raise_for_status()
    return response.json()


def file_hash(path):
    return sha256(path.read_bytes()).hexdigest()


def read_band(url, token, grid, shape):
    # Only the short local window is used. Never persist the signed URL.
    try:
        with rasterio.open(url + '?' + token) as band:
            require(str(band.crs) == CRS and band.res == (30, 30), 'Unexpected HLS grid')
            row, col = band.index(grid.c, grid.f)
            window = Window(col, row, shape[1], shape[0])
            require(band.window_transform(window) == grid, 'HLS alignment changed')
            values = band.read(1, window=window)
            require(values.shape == shape, 'Incomplete HLS window')
            return values
    except rasterio.errors.RasterioError:
        raise RuntimeError('Could not read HLS window, retry with fresh access') from None


def pool(mask, source, target):
    """Trim the 10 m crop to complete, exactly aligned 3×3 blocks."""
    x, y = ~target * (source.c, source.f)
    col, row = round(x * 3), round(y * 3)
    require(target * (col / 3, row / 3) == (source.c, source.f), 'Non-nesting grids')
    dx, dy = -col % 3, -row % 3
    h, w = (mask.shape[0] - dy) // 3, (mask.shape[1] - dx) // 3
    grid = source * rasterio.Affine.translation(dx, dy) * rasterio.Affine.scale(3)
    groups = mask[dy:dy + 3*h, dx:dx + 3*w].reshape(h, 3, w, 3)
    eligible = (groups != 255).all(axis=(1, 3))
    water = (groups == 1).sum(axis=(1, 3)) >= 5
    return grid, eligible, water


def evaluate(radar, optical, valid):
    tp = int((radar & optical & valid).sum())
    fp = int((radar & ~optical & valid).sum())
    fn = int((~radar & optical & valid).sum())
    tn = int((~radar & ~optical & valid).sum())
    def divide(a, b):
        return a / b if b else None
    return {'tp': tp, 'fp': fp, 'fn': fn, 'tn': tn, 'iou': divide(tp, tp + fp + fn),
            'precision': divide(tp, tp + fp), 'recall': divide(tp, tp + fn),
            'f1': divide(2 * tp, 2 * tp + fp + fn)}


def compare():
    cmr = json.loads((NASA / 'la-boca-2022.json').read_text())[DAY]
    entry = next(e for e in cmr['entries'] if e['title'] == PRODUCT)
    source_url = 'https://cmr.earthdata.nasa.gov/search/concepts/' + entry['id'] + '.umm_json'
    item = get(STAC)
    require(get(source_url)['GranuleUR'] == PRODUCT == item['id'], 'Different product')
    props = item['properties']
    stamp = datetime.fromisoformat(props['datetime'])
    require(abs((stamp - datetime.fromisoformat(entry['time_start'])).total_seconds()) < .001,
            'CMR and STAC timestamps differ')
    replay = json.loads((PUBLIC / 'data/diagnostics/la-boca-2022.json').read_text())
    radar = next(row for row in replay['observations'] if row['date'][:10] == DAY)
    mask_path = PUBLIC / radar['mask']['url'].lstrip('/')
    require(file_hash(mask_path) == radar['mask']['sha256'], 'Radar raster has changed')
    with rasterio.open(mask_path) as src:
        require(src.nodata == 255 and src.res == (10, 10) and str(src.crs) == CRS, 'Unexpected radar grid')
        grid, eligible, water = pool(src.read(1), src.transform, rasterio.Affine(*props['proj:transform'][:6]))

    # Use one short-lived token for the three windows in the same HLS container.
    token = get('https://planetarycomputer.microsoft.com/api/sas/v1/token/hls2euwest/hls2')['token']
    sources, bands = {}, {}
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MULTIRANGE='SERIAL',
                      GDAL_HTTP_MAX_RETRY='2', GDAL_HTTP_TIMEOUT='30', GDAL_HTTP_RETRY_DELAY='1'):
        for key in ('B03', 'B05', 'Fmask'):
            url = item['assets'][key]['href']
            require(url.startswith('https://hls2euwest.blob.core.windows.net/hls2/') and
                    '?' not in url and url.endswith(PRODUCT + '.' + key + '.tif'), 'Unexpected band')
            bands[key] = read_band(url, token, grid, eligible.shape)
            sources[key] = {'url': url, 'windowSha256': sha256(bands[key].tobytes()).hexdigest()}

    green, nir, qa = bands['B03'].astype(float), bands['B05'].astype(float), bands['Fmask']
    # Screen fill, cloud, adjacency, shadow, snow and high aerosol. Ignore Fmask water.
    clean = (qa != 255) & ((qa & 0b11110) == 0) & ((qa >> 6) != 3)
    valid = eligible & clean & (green >= 0) & (nir >= 0) & ((green + nir) > 0)
    require(valid.sum() > eligible.sum() * .5, 'Insufficient valid optical coverage')
    ndwi = np.divide(green - nir, green + nir, out=np.zeros_like(green), where=valid)
    return {
        'schemaVersion': 1, 'granuleId': entry['id'], 'productId': item['id'], 'platform': props['platform'],
        'sourceUrl': source_url, 'stac': STAC, 'acquiredAt': props['datetime'], 'radarDate': radar['date'],
        'offsetHours': (stamp - datetime.fromisoformat(radar['date'])).total_seconds() / 3600,
        'radarMask': radar['mask'], 'bands': sources,
        'crs': CRS, 'spacingMeters': 30, 'shape': list(valid.shape), 'transform': list(grid)[:6],
        'eligibleCells': int(eligible.sum()), 'usableCells': int(valid.sum()),
        'usableFraction': float(valid.sum()/eligible.sum()), 'tileCloudPercent': float(entry['cloud_cover']),
        'method': 'NDWI=(B03-B05)/(B03+B05)>0; Fmask bits 1-4 clear, AOT<3; radar majority >=5 of 9',
        'metrics': evaluate(water, ndwi > 0, valid),
        'sensitivity': {str(v): evaluate(water, ndwi > v, valid) for v in (-.1, .1)},
        'referenceIsGroundTruth': False, 'quality': 'cross_sensor_diagnostic',
        'codeSha256': file_hash(Path(__file__)),
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--publish', action='store_true', help='Write checked results after full retrieval')
    args = parser.parse_args()
    result = compare()
    if args.publish:
        result['generatedAt'] = datetime.now(timezone.utc).isoformat()
        OUT.write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    else:
        saved = json.loads(OUT.read_text())
        saved.pop('generatedAt')
        require(result == saved, 'Cross-check differs from published diagnostic')
    print(result['usableFraction'], result['metrics'])
