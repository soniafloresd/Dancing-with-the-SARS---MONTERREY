"""Preserve the v1 pixel classification exactly from unmodified RTC crop cache.

v2 uses the identical thresholds and preprocessing, then keeps the dominant
connected component. This archive retains every pre-v2 candidate pixel.
"""
import hashlib
import json
import numpy as np
import rasterio
from rasterio.features import geometry_mask
from scipy.ndimage import median_filter
from skimage.morphology import remove_small_objects
from process import CACHE, OUTPUT, now, save_json
from water import power_to_db, area_km2


def main():
    index = json.loads((OUTPUT / 'index.json').read_text(encoding='utf-8'))
    archive = CACHE / 'v1-original-masks'
    archive.mkdir(parents=True, exist_ok=True)
    audit = {'schemaVersion': 1, 'generatedAt': now(), 'algorithm': 'constrained-edge-otsu-v1',
             'purpose': 'Audit preservation of first experimental candidate masks before dominant-component filtering.',
             'preservationMethod': 'Reconstructed exactly from unchanged cached RTC windows using the unchanged recorded v1/v2 threshold and prefilter parameters; original numeric candidate counts verified against v2 before-filter counts.',
             'observations': []}
    for observation in index['observations']:
        metadata = json.loads((OUTPUT / observation['id'] / 'metadata.json').read_text(encoding='utf-8'))
        source = CACHE / f'{observation["areaId"]}-{metadata["sourceProductId"]}.tif'
        with rasterio.open(source) as src:
            power = src.read(1)
            affine, crs, nodata = src.transform, src.crs, src.nodata
        envelope = json.loads((CACHE / f'{observation["areaId"]}-aoi.json').read_text(encoding='utf-8'))
        aoi = geometry_mask([envelope['geometry']], power.shape, affine, invert=True)
        _, valid = power_to_db(power, nodata)
        filled = np.where(valid, power, np.nanmedian(power[valid]))
        db, _ = power_to_db(median_filter(filled, size=3))
        parameters = metadata['algorithm']
        mask = remove_small_objects((db <= parameters['thresholdDb']) & valid & aoi, max_size=8)
        expected_count = parameters['candidatePixelCountBeforeSpatialFilter']
        if int(mask.sum()) != expected_count:
            raise ValueError('v1 reconstruction does not match recorded original candidate count')
        destination = archive / f'{observation["id"]}-v1-mask.tif'
        with rasterio.open(destination, 'w', driver='GTiff', count=1, dtype='uint8',
                           height=mask.shape[0], width=mask.shape[1], crs=crs, transform=affine,
                           nodata=255, compress='deflate') as dst:
            dst.write(np.where(valid, mask.astype('uint8'), 255).astype('uint8'), 1)
        original_area = round(area_km2(mask, affine), 6)
        audit['observations'].append({'id': observation['id'], 'date': observation['date'],
            'sourceId': observation['sourceId'], 'quality': observation['quality'],
            'value': None if parameters['failed'] else original_area, 'unit': 'km2',
            'candidateAreaKm2': original_area, 'thresholdDb': parameters['thresholdDb'],
            'histogramSeparation': parameters['histogramSeparation'], 'medianFilterPixels': 3,
            'initialThresholdDb': -16, 'edgeBufferMeters': 150, 'minimumComponentPixels': 9,
            'sourceProductId': metadata['sourceProductId'], 'unsignedAssetUrls': metadata['unsignedAssetUrls'],
            'archivedMaskPath': str(destination.relative_to(CACHE.parent)).replace('\\', '/'),
            'archivedMaskSha256': hashlib.sha256(destination.read_bytes()).hexdigest()})
    save_json(OUTPUT / 'v1-values.json', audit)
    print(f'Preserved {len(audit["observations"])} v1 masks and original values.', flush=True)


if __name__ == '__main__':
    main()
