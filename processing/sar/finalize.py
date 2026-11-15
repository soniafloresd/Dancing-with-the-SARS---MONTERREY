"""Attach scientific agreement diagnostics to existing public artifacts."""
import json
from process import OUTPUT, now, save_json


def save_if_changed(path, value):
    if path.exists() and json.loads(path.read_text(encoding='utf-8')) == value:
        return
    save_json(path, value)


def main():
    index = json.loads((OUTPUT / 'index.json').read_text(encoding='utf-8'))
    sources = {source['id']: source for source in index['sources']}
    results = []
    for observation in index['observations']:
        folder = OUTPUT / observation['id']
        if not (folder / 'optical-crosscheck.json').exists():
            continue
        result = json.loads((folder / 'optical-crosscheck.json').read_text(encoding='utf-8'))
        result['assessmentRole'] = 'posthoc_diagnostic_not_held_out_validation'
        warning = 'The v2 dominant-component filter was selected after reviewing SCL agreement; these comparisons are post-hoc diagnostics, not held-out validation.'
        if warning not in result['limitations']:
            result['limitations'].append(warning)
        save_if_changed(folder / 'optical-crosscheck.json', result)
        results.append({'observationId': observation['id'], **result})
        metadata = json.loads((folder / 'metadata.json').read_text(encoding='utf-8'))
        metadata['measurementScope'] = 'Cuerpo principal conectado de agua candidata; puede omitir agua desconectada.'
        if result.get('status') == 'no_clear_reference':
            metadata['validation'] = {'status': 'no_clear_reference', 'heldOut': False,
                'referenceIsGroundTruth': False, 'referenceObservations': [], 'metrics': None,
                'artifact': f'/data/sar/{observation["id"]}/optical-crosscheck.json',
                'limitations': result['limitations']}
            save_if_changed(folder / 'metadata.json', metadata)
            continue
        source_id = 's2-scl-' + result['sourceProductId']
        metadata['validation'] = {'status': 'posthoc_optical_agreement_diagnostic', 'heldOut': False,
            'referenceIsGroundTruth': False, 'sourceId': source_id,
            'referenceObservations': [{'id': result['sourceProductId'], 'date': result['acquiredAt'],
                                      'dateOffsetDays': result['dateOffsetDays'], 'url': result['sourceUrl']}],
            'metrics': result['metrics'], 'clearAoiFraction': result['clearAoiFraction'],
            'artifact': f'/data/sar/{observation["id"]}/optical-crosscheck.json', 'limitations': result['limitations']}
        save_if_changed(folder / 'metadata.json', metadata)
        sources[source_id] = {'id': source_id, 'title': 'Sentinel-2 SCL optical agreement reference ' + result['acquiredAt'][:10],
            'provider': 'ESA / Copernicus; COG distribution Element 84', 'url': result['sourceUrl'],
            'retrievedAt': result['checkedAt'], 'license': 'Copernicus Sentinel Data Legal Notice',
            'version': result.get('collectionId', 'sentinel-2-l2a') + '; exact product ID in metadata', 'sensor': 'Sentinel-2 MSI',
            'maturity': 'Automated SCL reference, not ground truth', 'spatialCoverage': observation['areaId'],
            'temporalResolution': 'single acquisition', 'units': 'SCL class ID', 'resolutionMeters': 20,
            'pixelSpacingMeters': 20, 'method': 'Class 6 water; compare only clear classes 4,5,6 on 20m grid; post-hoc diagnostic only'}
    index['generatedAt'] = now()
    index['sources'] = list(sources.values())
    for warning in ['Water areas refer to the dominant connected candidate body; disconnected real pools may be omitted.',
                    'v2 was selected after SCL comparisons; overlap metrics are post-hoc diagnostics, not held-out validation or ground-truth accuracy.',
                    '2026 observations include Sentinel-1D; cross-platform quantitative comparability with the Sentinel-1A baseline is unvalidated.',
                    'Selected acquisitions have temporal gaps and seasonal differences; they are not a continuous annual record or annual averages.']:
        if warning not in index['warnings']:
            index['warnings'].append(warning)
    save_json(OUTPUT / 'optical-crosschecks.json', {'schemaVersion': 1, 'generatedAt': now(), 'results': results})
    save_json(OUTPUT / 'index.json', index)
    print(f'Attached {len(results)} diagnostic cross-checks without changing unvalidated/failed quality.', flush=True)


if __name__ == '__main__':
    main()
