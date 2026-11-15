"""Fetch public, dated NASA GIBS NISAR browse images. Never derive water area.

The source layer is an RGB visualization of real GCOV observations, not raw
numeric backscatter. No Earthdata credentials or full HDF5 downloads are used.
"""
import hashlib
import io
import json
import math
import requests
import numpy as np
from PIL import Image
from process import AREAS, OUTPUT, now, save_json
from check_nisar import collection_maturity

LAYER = 'NISAR_L2_Geocoded_Polarimetric_Covariance'
WMS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi'
WMTS = 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/'
GUIDE = 'https://nisar-docs.asf.alaska.edu/worldview/'


def fetch_one(session, record):
    area_id = record['areaId']
    area = AREAS[area_id]
    day = record['date'][:10]
    bbox = area['bbox']
    # Verify the delivered data day on the actual WMTS response, rather than
    # assuming the requested time was honored by a time-snapping service.
    tile_degrees = 288 / 2 ** 12
    column = math.floor((area['point'][0] + 180) / tile_degrees)
    row = math.floor((90 - area['point'][1]) / tile_degrees)
    probe_url = f'{WMTS}{LAYER}/default/{day}/15.625m/12/{row}/{column}.png'
    probe = session.get(probe_url, timeout=60)
    probe.raise_for_status()
    actual_time = probe.headers.get('Layer-Time-Actual')
    if actual_time is None or actual_time[:10] != day:
        raise ValueError('GIBS actual layer time is missing or differs from the catalog acquisition day')
    # Match the browse day and full AOI to catalog granules. These are source
    # evidence, not a claim that GIBS publishes per-pixel granule lineage.
    cmr = session.get('https://cmr.earthdata.nasa.gov/search/granules.json', params={
        'collection_concept_id': 'C3622241360-ASF', 'bounding_box': ','.join(map(str, bbox)),
        'temporal': f'{day}T00:00:00Z,{day}T23:59:59Z', 'page_size': 100}, timeout=60)
    cmr.raise_for_status()
    entries = cmr.json()['feed']['entry']
    if not entries:
        raise ValueError('No matching validated catalog granule for browse AOI/day')
    catalog = []
    for entry in entries:
        url = f'https://cmr.earthdata.nasa.gov/search/concepts/{entry["id"]}.umm_json'
        response = session.get(url, timeout=60)
        response.raise_for_status()
        umm = response.json()
        collection = umm['CollectionReference']
        interval = umm['TemporalExtent']['RangeDateTime']
        catalog.append({'id': entry['id'], 'productId': umm['GranuleUR'], 'sourceUrl': url,
                        'collectionShortName': collection['ShortName'], 'collectionVersion': collection['Version'],
                        'sourceMaturity': collection_maturity(collection['ShortName']),
                        'acquisitionStart': interval['BeginningDateTime'], 'acquisitionEnd': interval['EndingDateTime']})
    aspect = ((bbox[2] - bbox[0]) * math.cos(math.radians(area['point'][1]))) / (bbox[3] - bbox[1])
    width, height = (768, round(768 / aspect)) if aspect >= 1 else (round(768 * aspect), 768)
    params = {'service': 'WMS', 'version': '1.1.1', 'request': 'GetMap', 'layers': LAYER,
              'styles': '', 'format': 'image/png', 'srs': 'EPSG:4326', 'bbox': ','.join(map(str, bbox)),
              'width': width, 'height': height, 'time': day, 'transparent': 'TRUE'}
    response = session.get(WMS, params=params, timeout=90)
    response.raise_for_status()
    if len(response.content) > 5_000_000:
        raise ValueError('Browse image exceeds bounded five-megabyte limit')
    image = Image.open(io.BytesIO(response.content))
    if image.format != 'PNG' or image.size != (width, height):
        raise ValueError('Unexpected image format or dimensions')
    rgba = np.asarray(image.convert('RGBA'))
    opaque = rgba[:, :, 3] > 0
    if not opaque.any() or np.std(rgba[:, :, :3][opaque]) < 1:
        raise ValueError('Browse image is empty or constant')
    folder = OUTPUT / 'nisar-browse'
    folder.mkdir(parents=True, exist_ok=True)
    filename = f'{area_id}-{day}.png'
    (folder / filename).write_bytes(response.content)
    metadata = {'schemaVersion': 1, 'areaId': area_id, 'retrievedAt': now(),
                'provider': 'NASA GIBS / ASF', 'visualizationGuide': GUIDE,
                'requestedDate': day, 'actualLayerTime': actual_time,
                'actualLayerIdentifier': probe.headers.get('Layer-Identifier-Actual'),
                'timeVerificationUrl': probe_url,
                'timeVerificationHeaders': {key: probe.headers.get(key) for key in [
                    'Layer-Identifier-Request', 'Layer-Identifier-Actual', 'Layer-Time-Request', 'Layer-Time-Actual']},
                'imageRequestUrl': response.url, 'httpStatus': response.status_code,
                'mimeType': response.headers.get('Content-Type'), 'bytes': len(response.content),
                'sha256': hashlib.sha256(response.content).hexdigest(), 'crs': 'EPSG:4326', 'northUp': True,
                'bbox': bbox, 'width': width, 'height': height,
                'browseOpaqueFraction': float(opaque.mean()),
                'visualizationPixelSpacingMeters': 15.625,
                'outputPixelSpacingDegrees': [(bbox[2] - bbox[0]) / width, (bbox[3] - bbox[1]) / height],
                'sourceNativeResolution': 'Not determined from rendered browse image; GCOV source grid varies by frequency/mode.',
                'resolutionMethod': 'GIBS GCOV layer resamples source products to a nominal 15.625 m visualization grid; WMS renders that layer into the requested bounded image dimensions.',
                'catalogGranules': catalog,
                'catalogLinkageLimitation': 'Granules match the AOI and actual daily mosaic date; GIBS does not expose per-pixel granule lineage in this response.',
                'method': 'Unmodified NASA daily RGB GCOV false-color visualization, downloaded via public WMS; actual day independently verified from a high-resolution WMTS response and CMR UMM acquisition metadata.',
                'units': 'RGB display intensity', 'quality': 'visualization_only',
                'scientificBackscatterRead': False, 'waterAreaDerived': False,
                'limitations': ['RGB values are not numeric gamma0 backscatter and must not be thresholded for scientific water area.',
                               'Blue can indicate calm water, dry sand or frozen ground; rough water can appear red.',
                               'A daily best-available mosaic may include multiple acquisitions; exact times remain in catalog provenance.',
                               'Opaque browse coverage is not a scientific valid-data fraction.']}
    save_json(folder / f'{area_id}-{day}-metadata.json', metadata)
    source_id = f'gibs-nisar-{area_id}-{day}'
    source = {'id': source_id, 'title': f'NISAR GCOV false-color browse · {area["name"]} · {day}',
              'provider': 'NASA GIBS / ASF', 'url': GUIDE, 'retrievedAt': metadata['retrievedAt'],
              'license': 'NASA Earthdata open access; credit NASA/JPL-Caltech and ASF',
              'version': metadata['actualLayerIdentifier'], 'sensor': 'NISAR L-band SAR',
              'maturity': 'validated', 'maturityNote': 'Derived from UMM source collection; browse quality is visualization_only.',
              'spatialCoverage': bbox, 'temporalResolution': 'daily mosaic with actual acquisition times in metadata',
              'units': 'RGB display intensity', 'pixelSpacingMeters': 15.625,
              'visualizationPixelSpacingMeters': 15.625, 'nativeResolutionMeters': None,
              'resolutionNote': '15.625m is the provider visualization grid; native source resolution is not determined from RGB. Exported PNG pixel spacing is in sidecar metadata.',
              'method': metadata['method']}
    layer = {'id': f'nisar-browse-{area_id}-{day}', 'areaId': area_id, 'role': 'nisar_browse',
             'title': f'NISAR · vista previa, sin área derivada · {area["name"]}', 'kind': 'image',
             'date': record['date'], 'mosaicDate': day, 'actualLayerTime': actual_time,
             'sourceId': source_id, 'catalogSourceIds': [entry['id'] for entry in catalog],
             'sourceMaturity': 'validated', 'url': f'/data/sar/nisar-browse/{filename}',
             'bounds': [[bbox[1], bbox[0]], [bbox[3], bbox[2]]], 'units': 'RGB display intensity',
             'quality': 'visualization_only', 'metadata': f'/data/sar/nisar-browse/{area_id}-{day}-metadata.json',
             'warnings': ['Vista previa oficial en falso color; no contiene un área de agua derivada.',
                          'Azul no significa necesariamente agua. La fecha NISAR es independiente de la serie Sentinel-1 de 2022.']}
    print(json.dumps({'areaId': area_id, 'actualLayerTime': actual_time, 'bytes': len(response.content),
                      'opaqueBrowseFraction': metadata['browseOpaqueFraction'], 'sourceMaturity': 'validated'}), flush=True)
    return source, layer


def main():
    session = requests.Session()
    session.trust_env = False
    status = json.loads((OUTPUT / 'nisar-status.json').read_text(encoding='utf-8'))
    envelope = {'schemaVersion': 1, 'generatedAt': now(), 'status': 'partial', 'sources': [],
                'observations': [], 'layers': [], 'warnings': [
                    'Official NISAR RGB browse only. No scientific backscatter or water-area measurement is derived.',
                    'Scientific GCOV subsets still require an authorized Earthdata session.']}
    for record in status['observations']:
        source, layer = fetch_one(session, record)
        envelope['sources'].append(source)
        envelope['layers'].append(layer)
        envelope['generatedAt'] = now()
        envelope['status'] = 'ready' if len(envelope['layers']) == 3 else 'partial'
        save_json(OUTPUT / 'nisar-browse.json', envelope)


if __name__ == '__main__':
    main()
