"""Reproducible windowed Sentinel-1 RTC processing; never downloads full scenes.

Run with the repository .venv: python processing/sar/process.py --dates 2022-07-20
Outputs comply with docs/DATA_CONTRACT.md. Results remain unvalidated.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sys

import numpy as np
from PIL import Image
import rasterio
from rasterio.features import geometry_mask, shapes
from rasterio.transform import array_bounds, from_bounds
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.windows import from_bounds as window_from_bounds
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from scipy.ndimage import label
from shapely.geometry import shape, mapping, Point, box
from shapely.ops import transform as transform_geometry, unary_union
from pyproj import Transformer

from water import classify_water, area_km2

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'processing/sar/cache'
OUTPUT = ROOT / 'public/data/sar'
STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1'
JRC_BASE = 'https://s3.waw4-1.cloudferro.com/swift/v1/global-surface-water/download2024/Aggregated/VER1-5/extent/'
AREAS = {
    'cerro-prieto': {'name': 'Cerro Prieto', 'bbox': [-99.55, 24.80, -99.30, 25.05], 'point': [-99.42222222222223, 24.91611111111111]},
    'la-boca': {'name': 'La Boca', 'bbox': [-100.19, 25.38, -100.10, 25.48], 'point': [-100.14444444444445, 25.4325]},
    'el-cuchillo': {'name': 'El Cuchillo', 'bbox': [-99.50, 25.45, -99.15, 25.85], 'point': [-99.31916666666666, 25.63277777777778]},
}
TO_UTM = Transformer.from_crs(4326, 32614, always_xy=True).transform
TO_GEO = Transformer.from_crs(32614, 4326, always_xy=True).transform
SESSION = requests.Session()
SESSION.mount('https://', HTTPAdapter(max_retries=Retry(total=4, backoff_factor=1,
              status_forcelist=[429, 500, 502, 503, 504], allowed_methods=['GET', 'HEAD', 'POST'])))


def now():
    return datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')


def save_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=None if path.suffix == '.geojson' else 2, allow_nan=False), encoding='utf-8')
    temporary.replace(path)


def request_json(url, **kwargs):
    response = SESSION.get(url, timeout=90, **kwargs)
    response.raise_for_status()
    return response.json()


def reservoir_envelope(area_id):
    """Derive a source-backed connected water envelope, not an invented shoreline."""
    saved = CACHE / f'{area_id}-aoi.json'
    if saved.exists():
        record = json.loads(saved.read_text(encoding='utf-8'))
        return shape(record['geometry']), record
    area = AREAS[area_id]
    tile = '110W_30N' if area_id == 'la-boca' else '100W_30N'
    filename = f'extent_{tile}_v1_5_2024.tif'
    raster_path = CACHE / filename
    url = JRC_BASE + filename
    if not raster_path.exists():
        print(f'Downloading small JRC compressed tile {filename}', flush=True)
        response = SESSION.get(url, timeout=120)
        response.raise_for_status()
        if len(response.content) > 60_000_000:
            raise ValueError('JRC file unexpectedly exceeds 60 MB safety limit')
        raster_path.write_bytes(response.content)
    with rasterio.open(raster_path) as src:
        window = window_from_bounds(*area['bbox'], transform=src.transform).round_offsets().round_lengths()
        extent = src.read(1, window=window)
        affine = src.window_transform(window)
        source_crs = str(src.crs)
    components, _ = label(extent == 1)
    counts = np.bincount(components.ravel())
    if len(counts) < 2:
        raise ValueError(f'No JRC water component in {area_id}')
    counts[0] = 0
    component_id = int(counts.argmax())
    component = components == component_id
    geometry = unary_union([shape(g) for g, val in shapes(component.astype('uint8'), mask=component, transform=affine) if val == 1])
    projected = transform_geometry(TO_UTM, geometry)
    point_distance = float(projected.distance(transform_geometry(TO_UTM, Point(area['point']))))
    if point_distance > 2500:
        raise ValueError(f'Largest water component is too far from reservoir reference point: {area_id}')
    edge = bool(component[0].any() or component[-1].any() or component[:, 0].any() or component[:, -1].any())
    if edge:
        raise ValueError(f'JRC reservoir component reaches search bounds: expand bounds for {area_id}')
    envelope = projected.buffer(90)
    record = {'sourceId': 'jrc-gsw-extent-v1.5', 'sourceUrl': url, 'sourceVersion': '1.5',
              'retrievedAt': now(), 'temporalCoverage': '1984/2024', 'sourceCrs': source_crs,
              'nativePixelSpacingMeters': 30, 'bufferMeters': 90,
              'derivation': 'Largest connected maximum-observed-water component in configured reservoir search box; published reference-point distance checked; buffered 90m in EPSG:32614.',
              'referencePoint': area['point'], 'referencePointDistanceMeters': point_distance,
              'referencePointSource': 'https://archivo.revistas.ucr.ac.cr/index.php/rbt/article/download/19410/24515?inline=1',
              'maxExtentAreaKm2': projected.area / 1e6, 'touchesSearchBoundary': edge,
              'geometryCrs': 'EPSG:32614', 'geometry': mapping(envelope),
              'limitation': 'Historical observed-water envelope, not an official hydraulic boundary or current water mask.'}
    save_json(saved, record)
    save_json(OUTPUT / 'aoi' / f'{area_id}.geojson', {'type': 'FeatureCollection', 'features': [
        {'type': 'Feature', 'properties': {k: v for k, v in record.items() if k != 'geometry'},
         'geometry': mapping(transform_geometry(TO_GEO, envelope))}]})
    return envelope, record


def read_window(item, area_id, envelope):
    """Cache bounded windows only. SAS tokens are used in memory and never saved."""
    date = item['properties']['datetime'][:10]
    cached = CACHE / f'{area_id}-{item["id"]}.tif'
    if cached.exists():
        with rasterio.open(cached) as src:
            return src.read(), src.transform, src.crs, src.nodata
    arrays = []
    for polarization in ['vv', 'vh']:
        unsigned = item['assets'][polarization]['href']
        signed = request_json('https://planetarycomputer.microsoft.com/api/sas/v1/sign', params={'href': unsigned})['href']
        print(f'Reading COG window {area_id} {date} {polarization}', flush=True)
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_TIMEOUT='60',
                          GDAL_HTTP_MAX_RETRY='2', VSI_CACHE='TRUE', GDAL_CACHEMAX=64_000_000):
            with rasterio.open(signed) as src:
                bounds = transform_bounds(32614, src.crs, *envelope.buffer(200).bounds, densify_pts=21)
                window = window_from_bounds(*bounds, transform=src.transform).round_offsets().round_lengths()
                if window.width * window.height > 16_000_000:
                    raise ValueError('Window exceeds 16 million pixels safety limit')
                array = src.read(1, window=window)
                affine, crs, nodata = src.window_transform(window), src.crs, src.nodata
                arrays.append(array)
    data = np.stack(arrays)
    with rasterio.open(cached, 'w', driver='GTiff', width=data.shape[2], height=data.shape[1],
                       count=2, dtype='float32', crs=crs, transform=affine, nodata=nodata,
                       compress='deflate', tiled=True) as dst:
        dst.write(data)
        dst.set_band_description(1, 'VV gamma0 linear')
        dst.set_band_description(2, 'VH gamma0 linear')
    return data, affine, crs, nodata


def overview(db, valid, transform, crs, output):
    west, south, east, north = transform_bounds(crs, 4326, *array_bounds(*db.shape, transform), densify_pts=21)
    height, width = db.shape
    scale = min(1, 1024 / max(height, width))
    height, width = max(1, round(height * scale)), max(1, round(width * scale))
    dst_transform = from_bounds(west, south, east, north, width, height)
    target = np.full((height, width), np.nan, dtype='float32')
    reproject(db, target, src_transform=transform, src_crs=crs,
              dst_transform=dst_transform, dst_crs='EPSG:4326',
              src_nodata=np.nan, dst_nodata=np.nan, resampling=Resampling.bilinear)
    alpha = np.zeros((height, width), dtype='uint8')
    reproject(valid.astype('uint8') * 255, alpha, src_transform=transform, src_crs=crs,
              dst_transform=dst_transform, dst_crs='EPSG:4326', resampling=Resampling.nearest)
    gray = np.nan_to_num(np.clip((target + 30) / 30, 0, 1) * 255).astype('uint8')
    rgba = np.stack([gray, gray, gray, alpha], axis=2)
    Image.fromarray(rgba).save(output, optimize=True)
    return [[south, west], [north, east]]


def process(item, area_id):
    area = AREAS[area_id]
    date = item['properties']['datetime'][:10]
    observation_id = f'{area_id}-s1-{date}'
    folder = OUTPUT / observation_id
    folder.mkdir(parents=True, exist_ok=True)
    envelope, aoi_record = reservoir_envelope(area_id)
    data, affine, crs, nodata = read_window(item, area_id, envelope)
    if crs.to_epsg() != 32614:
        raise ValueError('Expected common metric CRS EPSG:32614 for these reservoir scenes')
    aoi = geometry_mask([mapping(envelope)], out_shape=data.shape[1:], transform=affine, invert=True)
    mask, valid, db, algorithm = classify_water(data[0], aoi, abs(affine.a), nodata)
    platform = item['properties'].get('platform', '').lower()
    comparison_flags = []
    if platform != 'sentinel-1a':
        comparison_flags.append('platform_change_from_2022_baseline')
    if not '06-01' <= date[5:] <= '08-31':
        comparison_flags.append('outside_midyear_comparison_window')
    coverage = float(np.count_nonzero(valid & aoi) / max(np.count_nonzero(aoi), 1))
    failed = algorithm['failed'] or coverage < .95
    quality = 'failed_quality' if failed else 'processed_unvalidated'
    if coverage < .95:
        algorithm['flags'].append('insufficient_spatial_coverage')
    area_value = None if failed else round(area_km2(mask, affine), 6)
    features = []
    for geom, value in shapes(mask.astype('uint8'), mask=mask, transform=affine):
        if value != 1:
            continue
        projected = shape(geom)
        features.append({'type': 'Feature', 'properties': {'class': 'candidate_open_water', 'quality': quality},
                         'geometry': mapping(transform_geometry(TO_GEO, projected.simplify(5, preserve_topology=True)))})
    save_json(folder / 'water.geojson', {'type': 'FeatureCollection', 'features': features})
    bounds = overview(db, valid, affine, crs, folder / 'radar.png')
    # Compact validity overview distinguishes no-data from a non-water measurement.
    overview(np.where(valid, 0, np.nan).astype('float32'), valid, affine, crs, folder / 'validity.png')
    source_id = 'pc-' + item['id']
    metadata = {'schemaVersion': 1, 'observationId': observation_id, 'processedAt': now(),
                'sourceItemUrl': f'{STAC}/collections/sentinel-1-rtc/items/{item["id"]}',
                'sourceProductId': item['id'], 'sourceProperties': item['properties'],
                'unsignedAssetUrls': {band: item['assets'][band]['href'] for band in ['vv', 'vh']},
                'sourceQuantity': 'terrain-corrected gamma naught power', 'sourceUnits': 'linear',
                'sourceFileChecksums': {band: item['assets'][band].get('file:checksum') for band in ['vv', 'vh']},
                'algorithm': algorithm, 'quality': quality, 'waterAreaKm2': area_value,
                'comparability': {'baselinePlatform': 'sentinel-1a', 'platform': platform,
                                  'relativeOrbit': item['properties'].get('sat:relative_orbit'),
                                  'orbitState': item['properties'].get('sat:orbit_state'),
                                  'flags': comparison_flags,
                                  'limitation': 'Individual acquisition, not an annual mean. Cross-platform and seasonal differences are not independently calibrated.'},
                'candidateAreaKm2': round(area_km2(mask, affine), 6), 'coverageFraction': coverage,
                'aoi': {k: v for k, v in aoi_record.items() if k != 'geometry'},
                'spatial': {'crs': str(crs), 'transform': list(affine)[:6], 'shape': list(mask.shape),
                            'pixelSpacingMeters': abs(affine.a), 'nativeResolutionMeters': [20, 22],
                            'displayCrs': 'EPSG:4326', 'displayBounds': bounds},
                'maskGeojsonSimplificationMeters': 5,
                'areaMethod': 'Count valid pixels in dominant connected candidate open-water component in EPSG:32614 multiplied by affine pixel area; excludes nodata and disconnected candidate components.',
                'validation': {'status': 'pending', 'referenceObservations': [], 'metrics': None},
                'codeSha256': hashlib.sha256((Path(__file__).parent / 'water.py').read_bytes()).hexdigest()}
    save_json(folder / 'metadata.json', metadata)
    base = f'/data/sar/{observation_id}'
    observation = {'id': observation_id, 'areaId': area_id, 'variable': 'surface_water_area',
                   'date': item['properties']['datetime'], 'value': area_value, 'unit': 'km2',
                   'sourceId': source_id, 'quality': quality, 'coverageFraction': coverage,
                   'assets': {'maskGeojson': base + '/water.geojson', 'radarImage': base + '/radar.png',
                              'bounds': bounds, 'metadata': base + '/metadata.json'}, 'flags': algorithm['flags'] + comparison_flags}
    source = {'id': source_id, 'title': f'Sentinel-1 RTC {date}', 'provider': 'ESA / Microsoft Planetary Computer',
              'url': metadata['sourceItemUrl'], 'retrievedAt': now(), 'license': 'proprietary (Copernicus Sentinel data terms)',
              'version': 'sentinel-1-rtc; source product ID and checksum in metadata', 'sensor': 'Sentinel-1 C-band SAR',
              'maturity': 'Provider RTC product; project classifier unvalidated', 'spatialCoverage': item['bbox'],
              'temporalResolution': 'single acquisition', 'units': 'gamma0 linear; derived water area km2',
              'method': 'Radiometric terrain correction by provider; local constrained Edge-Otsu baseline',
              'resolutionMeters': [20, 22], 'pixelSpacingMeters': 10}
    print(json.dumps({'id': observation_id, 'areaKm2': area_value, 'candidateKm2': metadata['candidateAreaKm2'],
                      'coverage': coverage, 'quality': quality, 'thresholdDb': algorithm.get('thresholdDb')}), flush=True)
    return observation, source


def select_annual_items(items, years=None, platform=None, required_geometry=None, latest=False):
    """One actual acquisition per year by date, with explicit platform/AOI filters."""
    by_year = {}
    wanted = {str(year) for year in years} if years else None
    for item in items:
        properties = item['properties']
        year = properties['datetime'][:4]
        if wanted and year not in wanted:
            continue
        if platform and properties.get('platform', '').lower() != platform.lower():
            continue
        if not {'vv', 'vh'}.issubset(item.get('assets', {})):
            continue
        if required_geometry is not None and not shape(item['geometry']).covers(required_geometry):
            continue
        target = datetime.fromisoformat(year + '-07-15')
        acquired = datetime.fromisoformat(properties['datetime'][:10])
        distance = -acquired.toordinal() if latest else abs((acquired - target).days)
        if year not in by_year or distance < by_year[year][0]:
            by_year[year] = (distance, item)
    return [value[1] for _, value in sorted(by_year.items())]


def find_items(dates, annual, years=None, platform=None, required_areas=None, latest=False):
    footprint = unary_union([transform_geometry(TO_GEO, reservoir_envelope(area)[0])
                             for area in required_areas]) if required_areas else None
    # Query a compact bounding polygon; enforce the full detailed AOI locally.
    # The JRC shoreline can exceed the STAC server's request-size limit.
    geometry = mapping(box(*footprint.bounds)) if footprint is not None else {
        'type': 'Point', 'coordinates': AREAS['cerro-prieto']['point']}
    start, end = ('2015-01-01', now()[:10]) if annual else (min(dates), max(dates))
    if years:
        start, end = f'{min(years)}-01-01', min(f'{max(years)}-12-31', now()[:10])
    payload = {'collections': ['sentinel-1-rtc'], 'intersects': geometry,
               'datetime': f'{start}T00:00:00Z/{end}T23:59:59Z', 'limit': 1000,
               'query': {'sat:relative_orbit': {'eq': 5}, 'sat:orbit_state': {'eq': 'ascending'}},
               'sortby': [{'field': 'datetime', 'direction': 'asc'}]}
    response = SESSION.post(STAC + '/search', json=payload, timeout=120)
    response.raise_for_status()
    result = response.json()
    items = result['features']
    while next((link for link in result.get('links', []) if link['rel'] == 'next'), None):
        link = next(link for link in result['links'] if link['rel'] == 'next')
        response = SESSION.post(link['href'], json=link.get('body', payload), timeout=120) if link.get('method') == 'POST' else SESSION.get(link['href'], timeout=120)
        response.raise_for_status()
        result = response.json()
        items.extend(result['features'])
    selected = [item for item in items if item['properties']['datetime'][:10] in dates]
    if annual:
        selected.extend(select_annual_items(items, years, platform, footprint, latest))
        missing = set(map(str, years or [])) - {item['properties']['datetime'][:4] for item in selected}
        if missing:
            print('No fully covering acquisition for requested years: ' + ', '.join(sorted(missing)), flush=True)
    return sorted({item['id']: item for item in selected}.values(), key=lambda item: item['properties']['datetime'])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dates', nargs='+', default=['2022-07-20'])
    parser.add_argument('--annual', action='store_true')
    parser.add_argument('--years', type=int, nargs='+', help='Process only selected annual years; implies --annual')
    parser.add_argument('--platform', help='Optional platform filter for annual selections, e.g. sentinel-1a')
    parser.add_argument('--latest', action='store_true', help='Use latest fully covering acquisition in each selected year instead of nearest July 15')
    parser.add_argument('--force', action='store_true', help='Reprocess selected observations using already cached bounded source windows')
    parser.add_argument('--areas', nargs='+', choices=list(AREAS), default=list(AREAS))
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    index_path = OUTPUT / 'index.json'
    index = json.loads(index_path.read_text(encoding='utf-8')) if index_path.exists() else {
        'schemaVersion': 1, 'generatedAt': now(), 'status': 'partial', 'sources': [], 'observations': [], 'layers': [],
        'warnings': ['Experimental SAR classification; independent validation pending.',
                     'Surface water area is not reservoir volume or storage percentage.',
                     'Annual views show actual individual acquisitions, not annual means.',
                     'NISAR scientific pixels pending authorized Earthdata access.']}
    sources = {source['id']: source for source in index['sources']}
    observations = {obs['id']: obs for obs in index['observations']}
    sources.setdefault('jrc-gsw-extent-v1.5', {'id': 'jrc-gsw-extent-v1.5', 'title': 'JRC Global Surface Water maximum observed extent',
        'provider': 'European Commission Joint Research Centre', 'url': 'https://global-surface-water.appspot.com/download',
        'retrievedAt': now(), 'license': 'Copernicus free and open access', 'version': '1.5 (1984–2024)',
        'sensor': 'Landsat optical archive', 'spatialCoverage': 'reservoir search areas', 'temporalResolution': '1984–2024 aggregate',
        'units': 'water occurrence class', 'method': 'Historical water envelope used only as processing AOI',
        'resolutionMeters': 30, 'pixelSpacingMeters': 30})
    annual = args.annual or bool(args.years)
    items = find_items([] if args.years else args.dates, annual, args.years,
                       args.platform or ('sentinel-1a' if annual else None), args.areas if annual else None, args.latest)
    if not items:
        raise RuntimeError('No matching real Sentinel-1 scenes found')
    for item in items:
        for area_id in args.areas:
            observation_id = f'{area_id}-s1-{item["properties"]["datetime"][:10]}'
            if observation_id in observations and not args.force:
                print(f'Already processed {observation_id}', flush=True)
                continue
            try:
                observation, source = process(item, area_id)
                observations[observation['id']] = observation
                sources[source['id']] = source
                index.update(generatedAt=now(), observations=sorted(observations.values(), key=lambda obs: (obs['date'], obs['areaId'])), sources=list(sources.values()))
                save_json(index_path, index)
            except Exception as exc:
                # Never log signed raster URLs embedded in network exception messages.
                print(f'FAILED {observation_id}: {type(exc).__name__}', flush=True)
                if isinstance(exc, requests.HTTPError) and exc.response is not None:
                    print(f'HTTP status: {exc.response.status_code}', flush=True)
                if isinstance(exc, ValueError):
                    print(str(exc), flush=True)
                raise SystemExit(1) from None


if __name__ == '__main__':
    main()
