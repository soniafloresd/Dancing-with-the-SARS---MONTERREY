"""Record real NISAR catalog/access evidence without credentials or full downloads."""
from urllib.parse import urlparse
import requests
from process import AREAS, OUTPUT, now, save_json

COLLECTIONS = [('C3622241360-ASF', 'validated'), ('C2854338529-ASF', 'provisional'), ('C3622214170-ASF', 'beta')]


def collection_maturity(short_name):
    """Filename PR is not maturity. Use the authoritative UMM collection."""
    return {'NISAR_L2_GCOV_V1': 'validated',
            'NISAR_L2_GCOV_PROVISIONAL_V1': 'provisional',
            'NISAR_L2_GCOV_BETA_V1': 'beta'}.get(short_name, 'unknown')


def main():
    # This probe intentionally makes no use of browser cookies, keychains or netrc.
    session = requests.Session()
    session.trust_env = False
    evidence = {'schemaVersion': 1, 'generatedAt': now(), 'status': 'access_pending',
                'sensor': 'NISAR L-band SAR', 'scientificPixelsProcessed': False,
                'observations': [], 'warnings': ['Catalog coverage is not a scientific pixel measurement.',
                'Use a normal authorized Earthdata Login session before bounded scientific reads; do not download full HDF5 products for the demo.']}
    for area_id, area in AREAS.items():
        params = [('point', ','.join(map(str, area['point']))), ('page_size', '1'), ('sort_key', '-start_date')]
        params.extend(('collection_concept_id[]', collection) for collection, _ in COLLECTIONS)
        response = session.get('https://cmr.earthdata.nasa.gov/search/granules.json', params=params, timeout=90)
        response.raise_for_status()
        entries = response.json()['feed']['entry']
        if not entries:
            evidence['observations'].append({'areaId': area_id, 'status': 'no_catalog_match'})
            continue
        item = entries[0]
        data_url = next((link['href'] for link in item.get('links', []) if link.get('href', '').startswith('https://') and link.get('href', '').endswith('.h5') and link.get('rel', '').endswith('/data#')), None)
        title = item['title']
        source_url = 'https://cmr.earthdata.nasa.gov/search/concepts/' + item['id'] + '.umm_json'
        umm_response = session.get(source_url, timeout=60)
        umm_response.raise_for_status()
        collection = umm_response.json()['CollectionReference']
        maturity = collection_maturity(collection['ShortName'])
        access = {'status': 'not_probed'}
        if data_url:
            head = session.head(data_url, allow_redirects=False, timeout=45)
            access = {'status': 'authentication_required' if head.status_code in (301, 302, 303, 307, 308, 401, 403) else 'response_received',
                      'httpStatus': head.status_code, 'redirectHost': urlparse(head.headers.get('location', '')).hostname,
                      'contentType': head.headers.get('content-type'), 'acceptRanges': head.headers.get('accept-ranges')}
        record = {'areaId': area_id, 'id': item['id'], 'productId': title, 'date': item.get('time_start'),
                  'sourceMaturity': maturity, 'collectionShortName': collection['ShortName'],
                  'collectionVersion': collection['Version'],
                  'maturityDerivation': 'Authoritative UMM CollectionReference.ShortName; never filename PR token.',
                  'sourceUrl': source_url,
                  'unsignedDataUrl': data_url, 'status': 'catalog_only', 'quality': 'unavailable',
                  'value': None, 'unit': 'km2', 'access': access}
        evidence['observations'].append(record)
        print(area_id, item['id'], access['status'], access.get('httpStatus'), flush=True)
    save_json(OUTPUT / 'nisar-status.json', evidence)


if __name__ == '__main__':
    main()
