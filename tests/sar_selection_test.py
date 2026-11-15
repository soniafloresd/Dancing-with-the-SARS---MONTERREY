import sys
from pathlib import Path
import unittest
from unittest.mock import patch, Mock
from shapely.geometry import box, mapping

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'processing/sar'))
from process import select_annual_items, find_items


def item(name, day, platform='SENTINEL-1A', geometry=None):
    return {'id': name, 'properties': {'datetime': day + 'T00:00:00Z', 'platform': platform},
            'geometry': mapping(geometry if geometry is not None else box(0, 0, 10, 10)),
            'assets': {'vv': {}, 'vh': {}}}


class SelectionTests(unittest.TestCase):
    def test_annual_selection_rejects_near_date_scene_missing_another_reservoir(self):
        scenes = [item('partial', '2026-07-15', geometry=box(0, 0, 5, 5)),
                  item('complete', '2026-07-18'), item('other-year', '2025-07-15')]
        selected = select_annual_items(scenes, [2026], 'sentinel-1a', box(1, 1, 9, 9))
        self.assertEqual([scene['id'] for scene in selected], ['complete'])

    def test_platform_case_changes_do_not_change_platform_identity(self):
        scenes = [item('different-platform', '2026-07-15', 'sentinel-1d'),
                  item('same-platform', '2026-07-17', 'sentinel-1a')]
        self.assertEqual(select_annual_items(scenes, [2026], 'SENTINEL-1A')[0]['id'], 'same-platform')

    def test_catalog_query_uses_requested_reservoir_not_fixed_cerro_prieto_point(self):
        footprint = box(-99.5, 25.5, -99.2, 25.8)
        response = Mock()
        response.json.return_value = {'features': [item('north-slice', '2026-07-18',
            'sentinel-1d', box(-100, 25, -99, 26))], 'links': []}
        with patch('process.reservoir_envelope', return_value=(footprint, {})), \
             patch('process.transform_geometry', side_effect=lambda transformer, geometry: geometry), \
             patch('process.SESSION.post', return_value=response) as post:
            selected = find_items([], True, [2026], 'sentinel-1d', ['el-cuchillo'])
        self.assertEqual(selected[0]['id'], 'north-slice')
        self.assertEqual(post.call_args.kwargs['json']['intersects'], mapping(footprint))

    def test_latest_selection_is_defined_by_date_not_classification_outcome(self):
        scenes = [item('midyear', '2026-07-15'), item('latest', '2026-11-13'),
                  item('partial-later', '2026-11-14', geometry=box(0, 0, 5, 5))]
        selected = select_annual_items(scenes, [2026], 'sentinel-1a', box(1, 1, 9, 9), latest=True)
        self.assertEqual(selected[0]['id'], 'latest')


if __name__ == '__main__':
    unittest.main()
