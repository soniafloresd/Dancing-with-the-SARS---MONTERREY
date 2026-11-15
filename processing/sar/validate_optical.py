"""Independent near-date Sentinel-2 SCL cross-check; not ground-truth validation."""
from datetime import datetime, timedelta
import json
import hashlib
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import geometry_mask, rasterize
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from shapely.geometry import shape, mapping
from shapely.ops import transform as transform_geometry

from process import CACHE, OUTPUT, SESSION, TO_GEO, TO_UTM, now, save_json, reservoir_envelope


def metrics(predicted, reference, eligible):
    tp = int(np.count_nonzero(predicted & reference & eligible))
    fp = int(np.count_nonzero(predicted & ~reference & eligible))
    fn = int(np.count_nonzero(~predicted & reference & eligible))
    tn = int(np.count_nonzero(~predicted & ~reference & eligible))
    return {'truePositivePixels': tp, 'falsePositivePixels': fp, 'falseNegativePixels': fn,
            'trueNegativePixels': tn, 'iou': tp / (tp + fp + fn) if tp + fp + fn else None,
            'waterPrecision': tp / (tp + fp) if tp + fp else None,
            'waterRecall': tp / (tp + fn) if tp + fn else None,
            'candidateWaterAreaOnClearPixelsKm2': (tp + fp) * .0004,
            'referenceWaterAreaOnClearPixelsKm2': (tp + fn) * .0004}


def crosscheck(observation):
    envelope, _ = reservoir_envelope(observation['areaId'])
    bbox = transform_geometry(TO_GEO, envelope).bounds
    acquired = datetime.fromisoformat(observation['date'].replace('Z', '+00:00'))
    since, until = acquired - timedelta(days=7), acquired + timedelta(days=7)
    payload = {'collections': ['sentinel-2-c1-l2a', 'sentinel-2-l2a'], 'bbox': list(bbox), 'limit': 100,
               'datetime': since.isoformat() + '/' + until.isoformat()}
    response = SESSION.post('https://earth-search.aws.element84.com/v1/search', json=payload, timeout=60)
    response.raise_for_status()
    items = response.json()['features']
    items.sort(key=lambda item: abs((datetime.fromisoformat(item['properties']['datetime'].replace('Z', '+00:00')) - acquired).total_seconds()))
    left, bottom, right, top = envelope.bounds
    left, bottom = np.floor(left / 20) * 20, np.floor(bottom / 20) * 20
    right, top = np.ceil(right / 20) * 20, np.ceil(top / 20) * 20
    width, height = int((right - left) / 20), int((top - bottom) / 20)
    transform = from_origin(left, top, 20, 20)
    aoi = geometry_mask([mapping(envelope)], (height, width), transform, invert=True)
    geo = json.loads((OUTPUT / observation['id'] / 'water.geojson').read_text(encoding='utf-8'))
    projected = [mapping(transform_geometry(TO_UTM, shape(f['geometry']))) for f in geo['features']]
    predicted = rasterize([(g, 1) for g in projected], (height, width), transform=transform).astype(bool) if projected else np.zeros((height, width), bool)
    attempts = []
    for item in items[:8]:
        url = item['assets']['scl']['href']
        cached = CACHE / f'{observation["areaId"]}-{item["id"]}-scl.tif'
        if cached.exists():
            with rasterio.open(cached) as src:
                scl = src.read(1)
        else:
            print('Optical cross-check read', observation['id'], item['id'], flush=True)
            with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_TIMEOUT='45',
                              GDAL_HTTP_CONNECTTIMEOUT='15', GDAL_HTTP_MULTIRANGE='SERIAL', GDAL_HTTP_MAX_RETRY='2'):
                with rasterio.open(url) as src:
                    with WarpedVRT(src, crs='EPSG:32614', transform=transform, width=width, height=height,
                                   resampling=Resampling.nearest) as vrt:
                        scl = vrt.read(1)
            with rasterio.open(cached, 'w', driver='GTiff', count=1, dtype='uint8', width=width, height=height,
                               crs='EPSG:32614', transform=transform, compress='deflate', nodata=0) as dst:
                dst.write(scl, 1)
        # High-confidence classes only: vegetation, bare ground, water. Shadows,
        # cloud, cirrus, snow, saturated and unclassified samples are excluded.
        eligible = aoi & np.isin(scl, [4, 5, 6])
        coverage = float(eligible.sum() / aoi.sum())
        attempts.append({'sourceProductId': item['id'], 'clearAoiFraction': coverage})
        if coverage < .9:
            continue
        optical_time = datetime.fromisoformat(item['properties']['datetime'].replace('Z', '+00:00'))
        result = {'status': 'crosschecked_not_ground_truth', 'checkedAt': now(),
                  'observationId': observation['id'],
                  'assessmentRole': 'posthoc_diagnostic_not_held_out_validation',
                  'maskSha256': hashlib.sha256((OUTPUT / observation['id'] / 'water.geojson').read_bytes()).hexdigest(),
                  'sourceProductId': item['id'], 'sourceUrl': f'https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/{item["id"]}',
                  'collectionId': item.get('collection', 'sentinel-2-l2a'),
                  'unsignedAssetUrl': url, 'acquiredAt': item['properties']['datetime'],
                  'dateOffsetDays': (optical_time - acquired).total_seconds() / 86400,
                  'referenceSensor': 'Sentinel-2 MSI', 'reference': 'Sen2Cor Level-2A SCL class 6 (water)',
                  'referencePixelSpacingMeters': 20, 'comparisonCrs': 'EPSG:32614', 'comparisonPixelSpacingMeters': 20,
                  'clearAoiFraction': coverage, 'excludedClasses': [0, 1, 2, 3, 7, 8, 9, 10, 11],
                  'metrics': metrics(predicted, scl == 6, eligible), 'sourceProperties': item['properties'],
                  'method': 'Rasterize exported SAR candidate polygons onto common 20m grid; compare only clear SCL vegetation/bare-ground/water pixels within JRC AOI.',
                  'limitations': ['SCL is an independent automated optical classification, not ground truth.',
                                 'The v2 dominant-component filter was selected after reviewing SCL agreement; these comparisons are post-hoc diagnostics, not held-out validation.',
                                 'Water can change between acquisitions; mixed shoreline pixels and co-registration affect agreement.',
                                 'This cross-check does not grant validated status to any SAR observation.'], 'attempts': attempts}
        result['sourceUrl'] = f'https://earth-search.aws.element84.com/v1/collections/{result["collectionId"]}/items/{item["id"]}'
        save_json(OUTPUT / observation['id'] / 'optical-crosscheck.json', result)
        print(json.dumps({'id': observation['id'], 'opticalDate': result['acquiredAt'], 'clear': coverage, **result['metrics']}), flush=True)
        return result
    result = {'status': 'no_clear_reference', 'checkedAt': now(), 'attempts': attempts,
              'observationId': observation['id'],
              'maskSha256': hashlib.sha256((OUTPUT / observation['id'] / 'water.geojson').read_bytes()).hexdigest(),
              'limitations': ['No nearby SCL scene passed 90% clear AOI coverage; no validation inferred.']}
    save_json(OUTPUT / observation['id'] / 'optical-crosscheck.json', result)
    return result


def main():
    index = json.loads((OUTPUT / 'index.json').read_text(encoding='utf-8'))
    results = []
    for observation in index['observations']:
        cached = OUTPUT / observation['id'] / 'optical-crosscheck.json'
        if cached.exists():
            previous = json.loads(cached.read_text(encoding='utf-8'))
            mask_hash = hashlib.sha256((OUTPUT / observation['id'] / 'water.geojson').read_bytes()).hexdigest()
            if previous.get('maskSha256') == mask_hash:
                results.append({'observationId': observation['id'], **previous})
                continue
        result = crosscheck(observation)
        results.append({'observationId': observation['id'], **result})
        save_json(OUTPUT / 'optical-crosschecks.json', {'schemaVersion': 1, 'generatedAt': now(), 'results': results})
    save_json(OUTPUT / 'optical-crosschecks.json', {'schemaVersion': 1, 'generatedAt': now(), 'results': results})


if __name__ == '__main__':
    main()
