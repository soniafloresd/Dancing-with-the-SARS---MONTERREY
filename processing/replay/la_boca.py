"""Reproduce published La Boca 2022 masks and stress-test interpretation.

Run with the pinned SAR environment. Reads small remote windows. By default,
compare the new calculations to the published packet without writing files.
"""
import argparse
from datetime import datetime, timezone, timedelta
import hashlib
import json
from pathlib import Path
import sys
import tempfile

import numpy as np
import rasterio
from rasterio.features import bounds, geometry_mask, rasterize
from rasterio.transform import Affine, from_origin
from rasterio.warp import transform_geom
from rasterio.windows import Window
from scipy.ndimage import label, median_filter
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'public/data'
OUT = DATA / 'diagnostics'
AOI = DATA / 'sar/aoi/la-boca.geojson'
SAR = ROOT / 'processing/sar'
sys.path.insert(0, str(SAR))
from water import classify_water, area_km2, power_to_db  # noqa: E402

DATES = ('2022-01-09', '2022-07-20', '2022-11-17')
CRS = 'EPSG:32614'
MANIFEST = 'la-boca-2022.json'
SESSION = requests.Session()
SESSION.mount('https://', HTTPAdapter(max_retries=Retry(
    total=3, backoff_factor=.5, status_forcelist=(429, 500, 502, 503, 504))))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def load(path):
    return json.loads(path.read_text(encoding='utf-8'))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def get(url, params=None):
    response = SESSION.get(url, params=params, timeout=30)
    response.raise_for_status()
    return response.json()


def offset_hours(radar, optical):
    return (datetime.fromisoformat(optical) - datetime.fromisoformat(radar)).total_seconds() / 3600


def read_aligned(url, transform, shape):
    """Read on the native Sentinel grid, refusing a half-cell offset."""
    height, width = shape
    require(0 < height * width < 1_000_000, 'Unexpected window')
    try:
        with rasterio.open(url) as src:
            require(str(src.crs) == CRS, 'Unexpected source CRS')
            row, col = src.index(transform.c, transform.f)
            window = Window(col, row, width, height)
            require(src.window_transform(window) == transform, 'Pixel grids differ')
            result = src.read(1, window=window)
            require(result.shape == tuple(shape), 'Truncated source window')
            return result, src.nodata
    except rasterio.errors.RasterioError:
        raise RuntimeError('Remote raster read failed. Rerun to obtain fresh access.') from None


def radar_input(meta, grid):
    item = get(meta['sourceItemUrl'])
    vv = item['assets']['vv']
    require(item['id'] == meta['sourceProductId'] and
            item['properties']['datetime'] == meta['sourceProperties']['datetime'] and
            vv['href'] == meta['unsignedAssetUrls']['vv'] and
            vv['file:checksum'] == meta['sourceFileChecksums']['vv'], 'Radar source changed')
    signed = get('https://planetarycomputer.microsoft.com/api/sas/v1/sign', {'href': vv['href']})
    return read_aligned(signed['href'], grid, meta['spatial']['shape'])


def dominant(candidates):
    """Match the 9-pixel sieve and four-connected largest pool."""
    groups, _ = label(candidates)
    sizes = np.bincount(groups.ravel())
    sizes[0] = 0
    largest = sizes.argmax()
    if sizes[largest] < 9:
        return np.zeros_like(candidates)
    return groups == largest


def perturb(power, valid, eligible, grid, base, db, threshold, all_pixels):
    filled = np.where(valid, power, np.nanmedian(power[valid]))
    filtered = median_filter(filled, size=3)
    smoothed, _ = power_to_db(filtered)
    require(np.array_equal(base, dominant(eligible & (smoothed <= threshold))), 'Sieve mismatch')
    # Average power in 2x2 blocks, preserving the AOI, sieve and threshold on the
    # original grid. This tests a change in spatial support, not a new sensor.
    padded = np.pad(filtered, [(0, s % 2) for s in filtered.shape], mode='edge')
    h, w = padded.shape
    blocks = padded.reshape(h//2, 2, w//2, 2).mean(axis=(1, 3))
    coarse_db, _ = power_to_db(blocks.repeat(2, 0).repeat(2, 1)[:base.shape[0], :base.shape[1]])
    return {
        'minus1DbKm2': area_km2(dominant(eligible & (smoothed <= threshold - 1)), grid),
        'plus1DbKm2': area_km2(dominant(eligible & (smoothed <= threshold + 1)), grid),
        'noMedianKm2': area_km2(dominant(eligible & (db <= threshold)), grid),
        'allPoolsKm2': all_pixels * abs(grid.determinant) / 1e6,
        'blockMean20mKm2': area_km2(dominant(eligible & (coarse_db <= threshold)), grid),
    }


def measures(prediction, reference, eligible):
    """Agreement, with radar as prediction and optical as comparator."""
    tp = int(np.count_nonzero(eligible & prediction & reference))
    fp = int(np.count_nonzero(eligible & prediction & ~reference))
    fn = int(np.count_nonzero(eligible & ~prediction & reference))
    tn = int(eligible.sum()) - tp - fp - fn
    return {
        'tp': tp, 'fp': fp, 'fn': fn, 'tn': tn,
        'iou': tp / (tp + fp + fn) if tp + fp + fn else None,
        'precision': tp / (tp + fp) if tp + fp else None,
        'recall': tp / (tp + fn) if tp + fn else None,
        'f1': 2 * tp / (2 * tp + fp + fn) if tp + fp + fn else None,
    }


def scene_class_grid(geometry):
    west, south, east, north = bounds(geometry)
    west, south = np.floor([west / 20, south / 20]) * 20
    east, north = np.ceil([east / 20, north / 20]) * 20
    grid = from_origin(west, north, 20, 20)
    shape = int((north - south) / 20), int((east - west) / 20)
    return grid, geometry_mask([geometry], shape, transform=grid, invert=True)


def posthoc(day, folder, geometry):
    """Independently reconstruct archived 20 m checks from raw SCL and GeoJSON."""
    ref = load(folder / 'optical-crosscheck.json')
    item = get(ref['sourceUrl'])
    require(item['id'] == ref['sourceProductId'] and
            item['properties']['datetime'] == ref['acquiredAt'] and
            item['assets']['scl']['href'] == ref['unsignedAssetUrl'], 'SCL source changed')
    grid, inside = scene_class_grid(geometry)
    scl, _ = read_aligned(ref['unsignedAssetUrl'], grid, inside.shape)
    outline = folder / 'water.geojson'
    require(sha(outline.read_bytes()) == ref['maskSha256'], 'Archived display mask changed')
    polygons = [transform_geom('EPSG:4326', CRS, f['geometry']) for f in load(outline)['features']]
    prediction = rasterize(polygons, out_shape=inside.shape, transform=grid).astype(bool)
    clear = inside & np.isin(scl, [4, 5, 6])
    result = measures(prediction, scl == 6, clear)
    m = ref['metrics']
    tp, fp, fn, tn = (m[key] for key in ('truePositivePixels', 'falsePositivePixels',
                                        'falseNegativePixels', 'trueNegativePixels'))
    # Keep the historical counts. Cell centers exactly on a polygon boundary
    # can flip sides after a floating-point CRS round trip.
    require(tp + fn == result['tp'] + result['fn'] and tn + fp == result['tn'] + result['fp'],
            'Reference water or clear-class count changed')
    for key, shifts in [('roundoffProbeIou', (-1e-6, 1e-6)), ('shift20mIou', (-20, 20))]:
        offsets = [(x, y) for x in shifts for y in shifts] if key == 'roundoffProbeIou' else [
            (0, 20), (0, -20), (20, 0), (-20, 0)]
        values = []
        for dx, dy in offsets:
            shifted = Affine.translation(dx, dy) * grid
            variant = rasterize(polygons, out_shape=inside.shape, transform=shifted).astype(bool)
            values.append(measures(variant, scl == 6, clear)['iou'])
        result[key] = {'min': min(values), 'max': max(values)}
    return dict(tp=tp, fp=fp, fn=fn, tn=tn, iou=m['iou'], precision=m['waterPrecision'],
                recall=m['waterRecall'], f1=2 * tp / (2 * tp + fp + fn),
                sourceUrl=ref['sourceUrl'], date=ref['acquiredAt'],
                offsetHours=offset_hours(day, ref['acquiredAt']),
                clearFraction=float(clear.sum() / inside.sum()), heldOut=False,
                referenceIsGroundTruth=False, spacingMeters=20, rerasterized=result)


def separate_optical(radar, grid, base, eligible):
    """First clear additional S2A scene by time, never by agreement."""
    at = datetime.fromisoformat(radar)
    dt = timedelta(days=7)
    url = 'https://earth-search.aws.element84.com/v1/search'
    time_range = '/'.join(d.isoformat().replace('+00:00', 'Z') for d in (at - dt, at + dt))
    data = get(url, dict(collections='sentinel-2-l2a', bbox='-100.16,25.40,-100.12,25.45',
                         datetime=time_range, limit=50))
    require(len(data['features']) == data['numberMatched'], 'Truncated optical search')
    observations = [item for item in data['features'] if item['id'].startswith('S2A_14RLP_')]
    observations.sort(key=lambda item: (abs(offset_hours(radar, item['properties']['datetime'])), item['id']))
    attempts = []
    result = {'status': 'insufficient_clear_pixels', 'date': None, 'offsetHours': None,
              'clearFraction': None, 'sourceUrl': None, 'iou': None, 'precision': None,
              'recall': None, 'f1': None, 'attempts': attempts, 'referenceIsGroundTruth': False,
              'rule': 'green_gt_nir_positive_B03_B08', 'spacingMeters': 10}
    for item in observations:
        optical = item['properties']['datetime']
        assets = item['assets']
        src = f"{url.removesuffix('/search')}/collections/sentinel-2-l2a/items/{item['id']}"
        # The SAR window starts at a 20 m corner. Expand native SCL cells to
        # their four children, cropping back to the odd-sized SAR window.
        scl, _ = read_aligned(assets['scl']['href'], grid * Affine.scale(2),
                              tuple((size + 1) // 2 for size in base.shape))
        scl = scl.repeat(2, axis=0).repeat(2, axis=1)[:base.shape[0], :base.shape[1]]
        clear = eligible & np.isin(scl, [4, 5, 6])
        attempt = {'id': item['id'], 'sourceUrl': src, 'date': optical,
                   'offsetHours': offset_hours(radar, optical),
                   'clearFraction': float(clear.sum() / eligible.sum())}
        attempts.append(attempt)
        if attempt['clearFraction'] < .90:
            continue
        scales = [assets[key]['raster:bands'][0] for key in ('green', 'nir')]
        require(scales[0]['scale'] == scales[1]['scale'] > 0 and
                scales[0].get('offset', 0) == scales[1].get('offset', 0),
                'Ordering of green and NIR would change with band-specific calibration')
        green, g_fill = read_aligned(assets['green']['href'], grid, base.shape)
        nir, n_fill = read_aligned(assets['nir']['href'], grid, base.shape)
        usable = clear & (green != g_fill) & (nir != n_fill) & (green > 0) & (nir > 0)
        attempt['usableFraction'] = float(usable.sum() / eligible.sum())
        if attempt['usableFraction'] < .90:
            continue
        result.update(attempt)
        result.update(measures(base, green > nir, usable))
        # These are diagnostic disagreements only. Shadows, rough water, true
        # change, mixed edges or optical errors cannot be isolated from them.
        result['radarOnlyKm2'] = result['fp'] / 10_000
        result['opticalOnlyKm2'] = result['fn'] / 10_000
        result.update(status='comparable', assets={k: assets[k]['href'] for k in ('green', 'nir', 'scl')})
        break
    return result


def write_mask(filename, grid, mask, eligible, meta):
    labels = np.where(eligible, mask, 255).astype(np.uint8)
    with rasterio.open(filename, 'w', driver='GTiff', crs=CRS, transform=grid, width=mask.shape[1],
                       height=mask.shape[0], count=1, dtype='uint8', compress='deflate', nodata=255) as out:
        out.write(labels, 1)
        out.set_band_description(1, 'Experimental dominant pool (1 retained, 0 other, 255 excluded)')
        out.update_tags(product=meta['sourceProductId'], observation=meta['observationId'],
                        acquired=meta['sourceProperties']['datetime'], method=meta['algorithm']['algorithm'],
                        quality=meta['quality'], citation='Contains modified Copernicus Sentinel data (2022)')
    return {'url': '/data/diagnostics/' + filename.name, 'sha256': sha(filename.read_bytes()),
            'crs': CRS, 'nodata': 255, 'pixelSpacingMeters': 10}


def replay(day, geometry, output):
    oid = f'la-boca-s1-{day}'
    folder = DATA / 'sar' / oid
    meta = load(folder / 'metadata.json')
    instant = meta['sourceProperties']['datetime']
    require(meta['observationId'] == oid and instant[:10] == day and meta['spatial']['crs'] == CRS and
            meta['quality'] == 'processed_unvalidated', 'Unexpected observation')
    require(meta['codeSha256'] == sha((SAR / 'water.py').read_text(encoding='utf-8').encode()),
            'The classification code changed')
    grid = Affine(*meta['spatial']['transform'])
    require(grid.a == 10 and grid.e == -10 and grid.b == grid.d == 0, 'Unexpected source grid')
    power, nodata = radar_input(meta, grid)
    inside = geometry_mask([geometry], power.shape, transform=grid, invert=True)
    mask, valid, db, stats = classify_water(power, inside, grid.a, nodata)
    eligible = valid & inside
    area = area_km2(mask, grid)
    require(not stats['failed'] and area == meta['waterAreaKm2'] and
            abs(stats['thresholdDb'] - meta['algorithm']['thresholdDb']) <= 1e-5, 'Radar result changed')
    for key in ('validPixelCount', 'retainedPixelCount', 'candidatePixelCountBeforeSpatialFilter'):
        require(stats[key] == meta['algorithm'][key], f'Count changed for {key}')
    print(f"{day} reproduced {stats['retainedPixelCount']} cells, {area:.4f} km2", flush=True)
    result = {
        'id': oid, 'date': instant, 'areaKm2': area, 'thresholdDb': stats['thresholdDb'],
        'retainedPixels': stats['retainedPixelCount'], 'validPixels': stats['validPixelCount'],
        'sourceUrl': meta['sourceItemUrl'], 'vvWindowSha256': sha(power.astype('<f4').tobytes()),
        'mask': write_mask(output / (oid + '.tif'), grid, mask, eligible, meta),
        'sensitivity': perturb(power, valid, eligible, grid, mask, db, stats['thresholdDb'],
                               stats['candidatePixelCountBeforeSpatialFilter']),
        'agreement': posthoc(instant, folder, geometry),
        'opticalCheck': separate_optical(instant, grid, mask, eligible),
    }
    print(day, result['opticalCheck']['status'], result['opticalCheck']['date'], flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--publish', action='store_true', help='Replace the three derived masks and diagnostic JSON')
    args = parser.parse_args()
    geometry = transform_geom('EPSG:4326', CRS, load(AOI)['features'][0]['geometry'])
    with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as temp, rasterio.Env(
            GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_TIMEOUT='45',
            GDAL_HTTP_MULTIRANGE='SERIAL', GDAL_HTTP_MAX_RETRY='2'):
        output = Path(temp)
        rows = [replay(day, geometry, output) for day in DATES]
        if args.publish:
            report = {
                'schemaVersion': 1, 'generatedAt': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
                'aoiSha256': sha(AOI.read_bytes()), 'replaySha256': sha(Path(__file__).read_text(encoding='utf-8').encode()),
                'classifierSha256': sha((SAR / 'water.py').read_text(encoding='utf-8').encode()),
                'quality': 'processed_unvalidated', 'observations': rows
            }
            (output / MANIFEST).write_text(json.dumps(report, indent=2, allow_nan=False) + '\n', encoding='utf-8')
            OUT.mkdir(exist_ok=True)
            for item in sorted(output.glob('*.tif')):
                item.replace(OUT / item.name)
            (output / MANIFEST).replace(OUT / MANIFEST)
        else:
            archive = load(OUT / MANIFEST)
            require(archive['aoiSha256'] == sha(AOI.read_bytes()), 'Study boundary changed')
            saved = archive['observations']
            for row, ref in zip(rows, saved, strict=True):
                for key in ('id', 'date', 'vvWindowSha256', 'areaKm2', 'sensitivity', 'opticalCheck'):
                    require(row[key] == ref[key], f"{row['id']} changed for {key}")
                name = row['id'] + '.tif'
                require(ref['mask']['sha256'] == sha((OUT / name).read_bytes()), 'Archived mask bytes changed')
                with rasterio.open(output / name) as fresh, rasterio.open(OUT / name) as prior:
                    require(fresh.crs == prior.crs and fresh.transform == prior.transform and
                            fresh.nodata == prior.nodata and np.array_equal(fresh.read(), prior.read()),
                            f'{name} differs from saved pixels or grid')
                print(row['id'], 'matched. Fresh 20 m polygon IoU:', row['agreement']['rerasterized']['iou'])


if __name__ == '__main__':
    main()
