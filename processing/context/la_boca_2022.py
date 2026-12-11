"""Reproject Sentinel-2 true-colour windows from the original 2022 cross-checks."""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image
import rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT
import requests

PUBLIC = Path(__file__).resolve().parents[2] / 'public'
OUT = PUBLIC / 'data/optical'
WEST, SOUTH, EAST, NORTH = -100.188, 25.3935, -100.088, 25.4565
RADAR_DAYS = ['2022-01-09', '2022-07-20', '2022-11-17']
# Manual review of the RGB footprint identified clouds missed by the SCL screen.
PARTLY_CLOUDY = {'S2B_14RLP_20221115_0_L2A'}


def window(asset, categorical=False):
    width, height = (500, 350) if categorical else (1000, 700)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MULTIRANGE='SERIAL',
                      GDAL_HTTP_MAX_RETRY='2', GDAL_HTTP_TIMEOUT='30', GDAL_HTTP_RETRY_DELAY='1'):
        with rasterio.open(asset['href']) as src:
            with WarpedVRT(src, crs='EPSG:4326', width=width, height=height,
                           transform=from_bounds(WEST, SOUTH, EAST, NORTH, width, height),
                           resampling=Resampling.nearest if categorical else Resampling.bilinear) as vrt:
                return vrt.read(1 if categorical else [1, 2, 3], masked=True)


def layer(day):
    ref_path = PUBLIC / f'data/sar/la-boca-s1-{day}/optical-crosscheck.json'
    ref = json.loads(ref_path.read_text(encoding='utf-8'))
    response = requests.get(ref['sourceUrl'], timeout=30)
    response.raise_for_status()
    item = response.json()
    if (item['id'] != ref['sourceProductId'] or item['properties']['datetime'] != ref['acquiredAt']
            or item['assets']['scl']['href'] != ref['unsignedAssetUrl']):
        raise ValueError(f'Original optical reference changed for {day}')
    scl = window(item['assets']['scl'], categorical=True)
    clear = np.isin(scl.filled(0), [4, 5, 6]).mean()
    rgb = window(item['assets']['visual'])
    valid = ~np.any(np.ma.getmaskarray(rgb), axis=0)
    if clear < .90 or valid.mean() < .99:
        raise ValueError(f'Insufficient display coverage for {day}')
    rgba = np.dstack([np.moveaxis(rgb.filled(0), 0, -1), valid.astype('uint8') * 255])
    image = OUT / f"{item['id']}.webp"
    Image.fromarray(rgba).save(image, 'WEBP', quality=90, method=6)
    return {
        'areaId': 'la-boca', 'radarDay': day, 'date': ref['acquiredAt'],
        'url': f'/data/optical/{image.name}', 'bounds': [[SOUTH, WEST], [NORTH, EAST]],
        'sourceUrl': ref['sourceUrl'], 'sourceProductId': item['id'],
        'visualUrl': item['assets']['visual']['href'], 'sclUrl': item['assets']['scl']['href'],
        'reference': '/' + ref_path.relative_to(PUBLIC).as_posix(),
        'clearSclFraction': float(clear), 'validFraction': float(valid.mean()),
        'partlyCloudy': item['id'] in PARTLY_CLOUDY,
        'sha256': hashlib.sha256(image.read_bytes()).hexdigest(),
    }


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    descriptor = {
        'schemaVersion': 1, 'layers': [layer(day) for day in RADAR_DAYS],
        'generatedAt': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
        'attribution': 'Contains modified Copernicus Sentinel data (2022) via Earth Search',
        'role': 'optical_context', 'sensor': 'Sentinel-2B MSI', 'product': 'L2A TCI',
        'crs': 'EPSG:4326', 'northUp': True, 'width': 1000, 'height': 700,
        'resampling': 'bilinear', 'clearSclClasses': [4, 5, 6],
    }
    (OUT / 'index.json').write_text(json.dumps(descriptor, indent=2) + '\n', encoding='utf-8')
